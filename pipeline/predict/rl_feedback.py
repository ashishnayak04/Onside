"""Online Reward/Penalty Feedback Loop for Onside.

Computes a per-match reward/penalty signal from finished ``track_record`` rows
using Brier score and outcome hit/miss:
  - Hit:     reward = +(1.0 - brier_score)   (higher confidence win = higher reward)
  - Miss:    penalty = -(brier_score)        (confident wrong pick = larger penalty)

Using exponential moving updates over recent finished matches, it also maintains
bounded per-team residual multipliers (attack/defense adjustment in [0.88, 1.12])
persisted in ``system_config`` under ``model_team_residuals``, plus summary stats
under ``model_rl_stats``.
"""

from __future__ import annotations

import json
import logging
import math

from db.connection import execute, fetch_all, fetch_one

log = logging.getLogger("rl_feedback")

RESIDUALS_KEY = "model_team_residuals"
RL_STATS_KEY = "model_rl_stats"
LEARNING_RATE = 0.04
MIN_MULT = 0.88
MAX_MULT = 1.12
DECAY = 0.96


def _outcome_vec(outcome: str | None) -> tuple[float, float, float] | None:
    if outcome == "home_win":
        return (1.0, 0.0, 0.0)
    if outcome == "draw":
        return (0.0, 1.0, 0.0)
    if outcome == "away_win":
        return (0.0, 0.0, 1.0)
    return None


def update_rl_feedback() -> dict:
    """Scan finished track_record rows, compute rewards/penalties, and update
    bounded per-team residual multipliers in system_config."""
    rows = fetch_all(
        """
        SELECT tr.predicted_outcome, tr.actual_outcome, tr.was_correct,
               tr.home_win_prob, tr.draw_prob, tr.away_win_prob,
               tr.actual_home_score, tr.actual_away_score,
               ht.name AS home_team, at.name AS away_team,
               p.predicted_home_score, p.predicted_away_score
        FROM track_record tr
        JOIN matches m ON tr.match_id = m.id
        JOIN teams ht ON m.home_team_id = ht.id
        JOIN teams at ON m.away_team_id = at.id
        JOIN predictions p ON tr.prediction_id = p.id
        WHERE tr.actual_outcome IS NOT NULL
          AND tr.home_win_prob IS NOT NULL
        ORDER BY tr.recorded_at ASC
        """
    )

    if not rows:
        stats = {"matches_scored": 0, "total_reward": 0.0, "avg_reward": 0.0, "avg_brier": 0.0, "teams_adjusted": 0}
        _store_json(RL_STATS_KEY, stats, "Online RL reward/penalty summary metrics")
        _store_json(RESIDUALS_KEY, {}, "Online RL bounded team attack/defense multipliers")
        return stats

    residuals: dict[str, dict[str, float]] = {}
    total_reward = 0.0
    total_brier = 0.0
    hits = 0

    for r in rows:
        y = _outcome_vec(r["actual_outcome"])
        if y is None:
            continue
        p = (float(r["home_win_prob"]), float(r["draw_prob"]), float(r["away_win_prob"]))
        brier = ((p[0] - y[0]) ** 2 + (p[1] - y[1]) ** 2 + (p[2] - y[2]) ** 2) / 3.0
        is_hit = bool(r["was_correct"])
        reward = (1.0 - brier) if is_hit else -brier
        total_reward += reward
        total_brier += brier
        if is_hit:
            hits += 1

        # Goal residual signal: actual vs predicted expected goals
        ah = r.get("actual_home_score")
        aa = r.get("actual_away_score")
        ph = r.get("predicted_home_score")
        pa = r.get("predicted_away_score")
        if ah is not None and aa is not None and ph is not None and pa is not None:
            err_h = max(-2.0, min(2.0, float(ah) - float(ph)))
            err_a = max(-2.0, min(2.0, float(aa) - float(pa)))

            ht = r["home_team"]
            at = r["away_team"]
            h_state = residuals.setdefault(ht, {"att": 1.0, "def": 1.0, "reward": 0.0, "n": 0})
            a_state = residuals.setdefault(at, {"att": 1.0, "def": 1.0, "reward": 0.0, "n": 0})

            # Decay toward 1.0 then apply bounded gradient step
            h_state["att"] = _clamp(1.0 + (h_state["att"] - 1.0) * DECAY + LEARNING_RATE * err_h)
            h_state["def"] = _clamp(1.0 + (h_state["def"] - 1.0) * DECAY + LEARNING_RATE * err_a)
            a_state["att"] = _clamp(1.0 + (a_state["att"] - 1.0) * DECAY + LEARNING_RATE * err_a)
            a_state["def"] = _clamp(1.0 + (a_state["def"] - 1.0) * DECAY + LEARNING_RATE * err_h)

            h_state["reward"] = round(h_state["reward"] + reward, 3)
            a_state["reward"] = round(a_state["reward"] + reward, 3)
            h_state["n"] += 1
            a_state["n"] += 1

    # Round stored multipliers cleanly
    for t, st in residuals.items():
        st["att"] = round(st["att"], 4)
        st["def"] = round(st["def"], 4)

    n = len(rows)
    stats = {
        "matches_scored": n,
        "hits": hits,
        "misses": n - hits,
        "total_reward": round(total_reward, 3),
        "avg_reward": round(total_reward / n, 4),
        "avg_brier": round(total_brier / n, 4),
        "teams_adjusted": len(residuals),
    }

    _store_json(RESIDUALS_KEY, residuals, "Online RL bounded team attack/defense multipliers")
    _store_json(RL_STATS_KEY, stats, "Online RL reward/penalty summary metrics")
    log.info(
        "RL feedback updated: %d matches | total_reward=%.3f | avg_brier=%.4f | %d teams adjusted",
        n, stats["total_reward"], stats["avg_brier"], len(residuals),
    )
    return stats


def _clamp(val: float) -> float:
    return max(MIN_MULT, min(MAX_MULT, val))


def _store_json(key: str, payload: dict, description: str) -> None:
    raw = json.dumps(payload)
    execute(
        """
        INSERT INTO system_config (key, value, category, description, is_secret)
        VALUES (%s, %s, 'model', %s, false)
        ON CONFLICT (key) DO UPDATE
          SET value = EXCLUDED.value,
              updated_at = NOW()
        """,
        (key, raw, description),
    )


def load_team_residuals() -> dict[str, dict[str, float]]:
    """Load persisted team residual multipliers from system_config."""
    row = fetch_one("SELECT value FROM system_config WHERE key = %s", (RESIDUALS_KEY,))
    if not row or not row.get("value"):
        return {}
    try:
        data = json.loads(row["value"])
        return data if isinstance(data, dict) else {}
    except (TypeError, ValueError):
        return {}
