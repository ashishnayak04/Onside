"""Live prediction generator.

Fits the goals + SOT hybrid Dixon-Coles on all completed La Liga history,
then predicts every scheduled match in ``matches`` and upserts rows into
``predictions``.

Team names coming from API-Football ("Atletico Madrid") differ from the
football-data.co.uk strings used at fit time ("Ath Madrid"), so an alias
map + fuzzy fallback bridges them.

Usage
-----
    python -m predict.generator            # predict all scheduled matches
"""

from __future__ import annotations

import json
import logging
import math

import numpy as np
import pandas as pd
from scipy.special import gammaln

from db.connection import fetch_all, transaction
from models.baseline_poisson import DixonColesModel
from predict.calibrator import (load_draw_bonus, pick_outcome,
                                load_temperature, apply_temperature,
                                load_market_blend, market_probs,
                                blend_with_market)
from predict.rl_feedback import load_team_residuals
from mapping.team_registry import resolve_fit_name

log = logging.getLogger("generator")

MODEL_VERSION = "dc-sot-hybrid-w0.4-xi0.004-calib-v1"
BLEND_W = 0.4
RECENCY_XI = 0.004

LABELS = ["home_win", "draw", "away_win"]


def _poisson_matrix(lam: float, mu: float, max_goals: int = 8) -> np.ndarray:
    xs = np.arange(max_goals + 1)
    log_pmf_h = xs * math.log(max(lam, 1e-10)) - lam - gammaln(xs + 1)
    log_pmf_a = xs * math.log(max(mu, 1e-10)) - mu - gammaln(xs + 1)
    m = np.exp(log_pmf_h[:, None] + log_pmf_a[None, :])
    return m / m.sum()


def outcome_probs(lam: float, mu: float, max_goals: int = 8) -> tuple[float, float, float]:
    p = _poisson_matrix(lam, mu, max_goals)
    return (
        float(np.tril(p, -1).sum()),   # home win
        float(np.trace(p)),           # draw
        float(np.triu(p, 1).sum()),   # away win
    )


def most_likely_score(lam: float, mu: float, max_goals: int = 8) -> tuple[int, int, float]:
    """Return (home_goals, away_goals, probability) for the modal Poisson scoreline."""
    p = _poisson_matrix(lam, mu, max_goals)
    idx = int(np.argmax(p))
    hg, ag = divmod(idx, p.shape[1])
    return int(hg), int(ag), float(p[hg, ag])


def score_grid(lam: float, mu: float, max_show: int = 4) -> list[list[float]]:
    """Return (max_show+1)x(max_show+1) probability grid for 0..max_show goals."""
    p = _poisson_matrix(lam, mu, max_goals=8)
    return [
        [round(float(p[i, j]), 4) for j in range(max_show + 1)]
        for i in range(max_show + 1)
    ]


def secondary_markets(lam: float, mu: float, p_home: float, p_draw: float, p_away: float, max_goals: int = 8) -> dict[str, float]:
    """Compute Over/Under 2.5, BTTS, and Double Chance probabilities."""
    p = _poisson_matrix(lam, mu, max_goals)
    hg = np.arange(max_goals + 1)[:, None]
    ag = np.arange(max_goals + 1)[None, :]
    over_2_5 = float(p[(hg + ag) >= 3].sum())
    btts_yes = float(p[(hg >= 1) & (ag >= 1)].sum())
    return {
        "over_2_5": round(over_2_5, 4),
        "under_2_5": round(1.0 - over_2_5, 4),
        "btts_yes": round(btts_yes, 4),
        "btts_no": round(1.0 - btts_yes, 4),
        "dc_1x": round(min(1.0, p_home + p_draw), 4),
        "dc_x2": round(min(1.0, p_draw + p_away), 4),
        "dc_12": round(min(1.0, p_home + p_away), 4),
    }


def load_history() -> pd.DataFrame:
    rows = fetch_all(
        "SELECT * FROM historical_matches WHERE competition = 'La Liga' ORDER BY match_date"
    )
    return pd.DataFrame(rows)


def fit_models() -> tuple[DixonColesModel, DixonColesModel | None, float | None]:
    df = load_history()
    g_model = DixonColesModel(recency_xi=RECENCY_XI)
    g_model.fit(df)

    sot_df = df.dropna(subset=["home_sot", "away_sot"]).copy()
    s_model = None
    conv = None
    if len(sot_df) >= 200:
        # Fit the SOT model with a FIXED rho=0 (no Dixon-Coles low-score
        # correlation adjustment). SOT is a higher-count distribution
        # (values ~1-17) and its few 0-0/1-1 rows drive the fitted rho to its
        # -1 bound, a degenerate fit. We only need the attack/defense rates
        # from this model, so disabling rho is both safer and stable.
        # Keep SOT as floats (e.g. 4.7) rather than ints so nothing truncates.
        sot_df["home_score"] = sot_df["home_sot"].astype(float)
        sot_df["away_score"] = sot_df["away_sot"].astype(float)
        s_model = DixonColesModel(recency_xi=RECENCY_XI, rho=0.0)
        s_model.fit(sot_df)
        conv = float(df["home_score"].sum() + df["away_score"].sum()) / float(
            sot_df["home_sot"].sum() + sot_df["away_sot"].sum()
        )
    return g_model, s_model, conv


def _sanitize_snapshot(data) -> dict:
    """Recursively coerce feature values to JSON-serializable primitives and
    round floats, preserving lists of primitives."""
    def coerce(v):
        if isinstance(v, (bool, int, str)) or v is None:
            return v
        if isinstance(v, float):
            return round(float(v), 3)
        if isinstance(v, list):
            items = [coerce(x) for x in v]
            return [x for x in items if x is not None]
        if isinstance(v, dict):
            again = {k: coerce(x) for k, x in v.items()}
            return {k: x for k, x in again.items() if x is not None}
        return None

    out = coerce(data)
    return out if isinstance(out, dict) else {}


def _build_explain(
    home_team: str,
    away_team: str,
    engineered: dict | None,
    lam: float,
    mu: float,
    p_home: float,
    p_draw: float,
    p_away: float,
) -> dict:
    """Build structured, human-readable explainability data for the UI."""
    eng = engineered or {}
    home_form = {
        "pts": int(eng.get("home_form_points", 0) or 0),
        "w": int(eng.get("home_form_wins", 0) or 0),
        "d": int(eng.get("home_form_draws", 0) or 0),
        "l": int(eng.get("home_form_losses", 0) or 0),
        "gf": round(float(eng.get("home_form_goals_for", 0) or 0), 2),
        "ga": round(float(eng.get("home_form_goals_against", 0) or 0), 2),
        "matches": int(eng.get("home_form_matches", 0) or 0),
        "last10_pts": int(eng.get("home_10_points", 0) or 0),
    }
    away_form = {
        "pts": int(eng.get("away_form_points", 0) or 0),
        "w": int(eng.get("away_form_wins", 0) or 0),
        "d": int(eng.get("away_form_draws", 0) or 0),
        "l": int(eng.get("away_form_losses", 0) or 0),
        "gf": round(float(eng.get("away_form_goals_for", 0) or 0), 2),
        "ga": round(float(eng.get("away_form_goals_against", 0) or 0), 2),
        "matches": int(eng.get("away_form_matches", 0) or 0),
        "last10_pts": int(eng.get("away_10_points", 0) or 0),
    }
    h2h = {
        "matches": int(eng.get("h2h_matches", 0) or 0),
        "home_wins": int(eng.get("h2h_home_wins", 0) or 0),
        "draws": int(eng.get("h2h_draws", 0) or 0),
        "away_wins": int(eng.get("h2h_away_wins", 0) or 0),
        "avg_goals": round(float(eng.get("h2h_avg_goals", 0) or 0), 2),
    }
    rest_days = {
        "home": int(eng.get("home_rest_days", 14) or 14),
        "away": int(eng.get("away_rest_days", 14) or 14),
    }
    splits = {
        "home_avg_gf": round(float(eng.get("home_home_avg_gf", 0) or 0), 2),
        "home_avg_ga": round(float(eng.get("home_home_avg_ga", 0) or 0), 2),
        "home_win_rate": round(float(eng.get("home_home_win_rate", 0) or 0), 2),
        "home_matches": int(eng.get("home_home_matches", 0) or 0),
        "away_avg_gf": round(float(eng.get("away_away_avg_gf", 0) or 0), 2),
        "away_avg_ga": round(float(eng.get("away_away_avg_ga", 0) or 0), 2),
        "away_win_rate": round(float(eng.get("away_away_win_rate", 0) or 0), 2),
        "away_matches": int(eng.get("away_away_matches", 0) or 0),
    }

    drivers: list[str] = []
    drivers.append(
        f"Expected goals model projects {lam:.2f} xG for {home_team} vs {mu:.2f} xG for {away_team}."
    )
    if home_form["matches"] > 0 and away_form["matches"] > 0:
        if home_form["pts"] - away_form["pts"] >= 4:
            drivers.append(
                f"{home_team} carry stronger recent form ({home_form['pts']} pts vs {away_form['pts']} pts in last {home_form['matches']})."
            )
        elif away_form["pts"] - home_form["pts"] >= 4:
            drivers.append(
                f"{away_team} carry stronger recent form ({away_form['pts']} pts vs {home_form['pts']} pts in last {away_form['matches']})."
            )
        else:
            drivers.append(
                f"Recent 5-match form is evenly matched ({home_team} {home_form['pts']} pts · {away_team} {away_form['pts']} pts)."
            )
    if splits["home_matches"] >= 3 and splits["away_matches"] >= 3:
        drivers.append(
            f"Venue splits: {home_team} win {round(splits['home_win_rate'] * 100)}% at home ({splits['home_avg_gf']:.2f} GF); "
            f"{away_team} win {round(splits['away_win_rate'] * 100)}% away ({splits['away_avg_gf']:.2f} GF)."
        )
    if h2h["matches"] >= 2:
        drivers.append(
            f"Last {h2h['matches']} H2H meetings: {h2h['home_wins']} {home_team} wins · {h2h['draws']} draws · {h2h['away_wins']} {away_team} wins ({h2h['avg_goals']:.2f} avg goals)."
        )
    rest_diff = rest_days["home"] - rest_days["away"]
    if abs(rest_diff) >= 2 and rest_days["home"] < 14 and rest_days["away"] < 14:
        more_rested = home_team if rest_diff > 0 else away_team
        drivers.append(
            f"Schedule rest edge: {more_rested} have {abs(rest_diff)} more days of recovery ({rest_days['home']}d vs {rest_days['away']}d)."
        )
    if max(p_home, p_draw, p_away) < 0.42:
        drivers.append("Tight probability spread — high-variance matchup with meaningful draw/upset risk.")

    return {
        "home_form": home_form,
        "away_form": away_form,
        "h2h": h2h,
        "rest_days": rest_days,
        "splits": splits,
        "drivers": drivers,
    }


def resolve_fd_name(api_name: str, known_teams: list[str]) -> str:
    return resolve_fit_name(api_name, known_teams)


def generate(features_by_match: dict[str, dict] | None = None) -> int:
    """Generate and upsert predictions for all scheduled matches.

    Parameters
    ----------
    features_by_match : dict[str, dict] | None
        Optional mapping of ``match_id`` (as str) -> dict of engineered
        features (rolling form, h2h, rest days, splits ...). When present
        these are merged into each prediction's ``feature_snapshot`` for
        explainability. Falls back to the model's own minimal snapshot.
    """
    g_model, s_model, conv = fit_models()
    known_teams = sorted(set(g_model.attack) | set(g_model.defense))

    # The calibrated decision rule: learned from past track-record results so
    # draws (and wins) are called at realistic rates instead of never.
    draw_bonus = load_draw_bonus()
    temperature = load_temperature()
    market_w = load_market_blend()
    team_residuals = load_team_residuals()
    log.info("Using draw bonus %.3f, temperature %.2f, market blend %.2f, rl_teams=%d",
             draw_bonus, temperature, market_w, len(team_residuals))

    fixtures = fetch_all(
        """
        SELECT m.id, m.match_date, ht.name AS home_team, at.name AS away_team,
               m.odds_home, m.odds_draw, m.odds_away
        FROM matches m
        JOIN teams ht ON m.home_team_id = ht.id
        JOIN teams at ON m.away_team_id = at.id
        WHERE m.status = 'scheduled'
        ORDER BY m.match_date
        """
    )
    if not fixtures:
        log.info("No scheduled matches found — nothing to predict")
        return 0
    log.info("Predicting %d scheduled matches", len(fixtures))

    n_new = 0
    with transaction() as conn:
        with conn.cursor() as cur:
            for fx in fixtures:
                h = resolve_fd_name(fx["home_team"], known_teams)
                a = resolve_fd_name(fx["away_team"], known_teams)

                lam_g, mu_g = g_model.rate_params(h, a)
                lam, mu = lam_g, mu_g
                if s_model is not None:
                    lam_s, mu_s = s_model.rate_params(h, a)
                    lam = math.exp((1 - BLEND_W) * math.log(lam_g)
                                   + BLEND_W * (math.log(lam_s) + math.log(conv)))
                    mu = math.exp((1 - BLEND_W) * math.log(mu_g)
                                  + BLEND_W * (math.log(mu_s) + math.log(conv)))

                # Apply online RL residual multipliers (bounded [0.88, 1.12])
                h_res = team_residuals.get(fx["home_team"], {})
                a_res = team_residuals.get(fx["away_team"], {})
                lam_mult = float(h_res.get("att", 1.0)) * float(a_res.get("def", 1.0))
                mu_mult = float(a_res.get("att", 1.0)) * float(h_res.get("def", 1.0))
                lam = max(0.2, lam * lam_mult)
                mu = max(0.2, mu * mu_mult)

                probs = np.array(outcome_probs(lam, mu))

                # Probability calibration (temperature) then optional market blend.
                calib = apply_temperature(probs.reshape(1, -1), float(temperature))[0]
                mkt = market_probs(fx.get("odds_home"), fx.get("odds_draw"),
                                   fx.get("odds_away"))
                if mkt is not None:
                    calib = blend_with_market(calib, mkt, float(market_w))

                p_home, p_draw, p_away = float(calib[0]), float(calib[1]), float(calib[2])
                pred_outcome = pick_outcome(p_home, p_draw, p_away, draw_bonus)
                confidence = float(max(p_home, p_draw, p_away))
                ml_hg, ml_ag, ml_prob = most_likely_score(lam, mu)
                mkts = secondary_markets(lam, mu, p_home, p_draw, p_away)
                grid = score_grid(lam, mu, max_show=4)

                engineered = (features_by_match or {}).get(str(fx["id"]))
                snapshot = {
                    "lambda": round(lam, 3),
                    "mu": round(mu, 3),
                    "blend_w": BLEND_W,
                    "recency_xi": RECENCY_XI,
                    "temperature": round(float(temperature), 3),
                    "market_blend_w": round(float(market_w), 3),
                    "rl_adjustment": {
                        "home_mult": round(lam_mult, 4),
                        "away_mult": round(mu_mult, 4),
                    },
                    "most_likely_score": [ml_hg, ml_ag],
                    "most_likely_score_prob": round(ml_prob, 4),
                    "score_matrix": grid,
                    "markets": mkts,
                    "fair_odds": {
                        "home": round(1.0 / max(p_home, 1e-4), 2),
                        "draw": round(1.0 / max(p_draw, 1e-4), 2),
                        "away": round(1.0 / max(p_away, 1e-4), 2),
                    },
                    "explain": _build_explain(
                        fx["home_team"], fx["away_team"], engineered,
                        lam, mu, p_home, p_draw, p_away,
                    ),
                }
                if mkt is not None:
                    snapshot["market_probs"] = [round(float(x), 4) for x in mkt]
                if engineered:
                    snapshot["engineered"] = _sanitize_snapshot(engineered)

                cur.execute("DELETE FROM predictions WHERE match_id = %s AND model_version = %s",
                            (fx["id"], MODEL_VERSION))
                cur.execute(
                    """
                    INSERT INTO predictions
                      (match_id, predicted_home_score, predicted_away_score,
                       predicted_outcome, home_win_prob, draw_prob, away_win_prob,
                       confidence, feature_snapshot, model_version)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        fx["id"],
                        round(lam, 2),
                        round(mu, 2),
                        pred_outcome,
                        round(p_home, 4),
                        round(p_draw, 4),
                        round(p_away, 4),
                        round(confidence, 4),
                        json.dumps(snapshot),
                        MODEL_VERSION,
                    ),
                )
                n_new += 1
                log.info("%s vs %s -> P(H/D/A)=%.2f/%.2f/%.2f [%s]",
                         fx["home_team"], fx["away_team"],
                         p_home, p_draw, p_away, pred_outcome)
    return n_new


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    count = generate()
    log.info("Generated %d predictions", count)
