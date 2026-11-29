"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type {
  ExplainData,
  FeatureSnapshot,
  PlayerPropRow,
} from "@/lib/queries";
import { TeamLogo } from "@/components/TeamLogo";
import { TeamDrawer } from "@/components/TeamDrawer";
import { formatISTDateTime } from "@/lib/time";
import { getOneLineSuggestion } from "@/lib/suggestion";
import { COMP_THEMES, getCompThemeId } from "@/lib/theme";

interface MatchData {
  id: string;
  competition: string;
  season: string | null;
  match_date: string;
  status: string;
  venue: string | null;
  home_team_id: string;
  home_team_name: string;
  home_short: string | null;
  home_logo: string | null;
  away_team_id: string;
  away_team_name: string;
  away_short: string | null;
  away_logo: string | null;
  home_score: number | null;
  away_score: number | null;
}

interface PredictionData {
  id: string;
  predicted_home_score: number;
  predicted_away_score: number;
  predicted_outcome: "home_win" | "draw" | "away_win";
  home_win_prob: number;
  draw_prob: number;
  away_win_prob: number;
  confidence: number;
  model_version: string | null;
  feature_snapshot: FeatureSnapshot | null;
}

function synthesizeExplain(snapshot: FeatureSnapshot | null): ExplainData | null {
  if (!snapshot) return null;
  if (snapshot.explain) return snapshot.explain;
  const eng = snapshot.engineered;
  if (!eng) return null;
  return {
    home_form: {
      pts: Number(eng.home_form_points ?? 0),
      w: Number(eng.home_form_wins ?? 0),
      d: Number(eng.home_form_draws ?? 0),
      l: Number(eng.home_form_losses ?? 0),
      gf: Number(eng.home_form_goals_for ?? 0),
      ga: Number(eng.home_form_goals_against ?? 0),
      matches: Number(eng.home_form_matches ?? 0),
      last10_pts: Number(eng.home_10_points ?? 0),
    },
    away_form: {
      pts: Number(eng.away_form_points ?? 0),
      w: Number(eng.away_form_wins ?? 0),
      d: Number(eng.away_form_draws ?? 0),
      l: Number(eng.away_form_losses ?? 0),
      gf: Number(eng.away_form_goals_for ?? 0),
      ga: Number(eng.away_form_goals_against ?? 0),
      matches: Number(eng.away_form_matches ?? 0),
      last10_pts: Number(eng.away_10_points ?? 0),
    },
    h2h: {
      matches: Number(eng.h2h_matches ?? 0),
      home_wins: Number(eng.h2h_home_wins ?? 0),
      draws: Number(eng.h2h_draws ?? 0),
      away_wins: Number(eng.h2h_away_wins ?? 0),
      avg_goals: Number(eng.h2h_avg_goals ?? 0),
    },
    rest_days: {
      home: Number(eng.home_rest_days ?? 14),
      away: Number(eng.away_rest_days ?? 14),
    },
    splits: {
      home_avg_gf: Number(eng.home_home_avg_gf ?? 0),
      home_avg_ga: Number(eng.home_home_avg_ga ?? 0),
      home_win_rate: Number(eng.home_home_win_rate ?? 0),
      home_matches: Number(eng.home_home_matches ?? 0),
      away_avg_gf: Number(eng.away_away_avg_gf ?? 0),
      away_avg_ga: Number(eng.away_away_avg_ga ?? 0),
      away_win_rate: Number(eng.away_away_win_rate ?? 0),
      away_matches: Number(eng.away_away_matches ?? 0),
    },
    drivers: [],
  };
}

export function MatchDetailClient({
  match,
  prediction,
  playerPredictions,
}: {
  match: MatchData;
  prediction: PredictionData | null;
  playerPredictions: PlayerPropRow[];
}) {
  const [teamFilter, setTeamFilter] = useState<"all" | "home" | "away">("all");
  const [posFilter, setPosFilter] = useState<string>("All");
  const [propSort, setPropSort] = useState<"goal" | "assist" | "sot">("goal");
  const [drawerTeamId, setDrawerTeamId] = useState<string | null>(null);

  const snapshot = prediction?.feature_snapshot ?? null;
  const explain = synthesizeExplain(snapshot);

  const hPct = prediction ? Math.round(prediction.home_win_prob * 100) : 0;
  const dPct = prediction ? Math.round(prediction.draw_prob * 100) : 0;
  const aPct = prediction ? Math.round(prediction.away_win_prob * 100) : 0;
  const suggestion = prediction
    ? getOneLineSuggestion({
        homeTeam: match.home_team_name,
        awayTeam: match.away_team_name,
        homeProb: prediction.home_win_prob,
        drawProb: prediction.draw_prob,
        awayProb: prediction.away_win_prob,
        predictedOutcome: prediction.predicted_outcome,
        markets: snapshot?.markets,
      })
    : null;

  const filteredProps = useMemo(() => {
    let list = playerPredictions.filter((p) => {
      if (teamFilter === "home" && p.team_name !== match.home_team_name) return false;
      if (teamFilter === "away" && p.team_name !== match.away_team_name) return false;
      if (posFilter !== "All" && (p.position ?? "") !== posFilter) return false;
      return true;
    });
    list = [...list].sort((a, b) => {
      if (propSort === "assist") return b.assist_prob - a.assist_prob;
      if (propSort === "sot") return b.shots_on_target_prob - a.shots_on_target_prob;
      return b.goal_prob - a.goal_prob;
    });
    return list;
  }, [playerPredictions, teamFilter, posFilter, propSort, match.home_team_name, match.away_team_name]);

  const theme = COMP_THEMES[getCompThemeId(match.competition)];

  return (
    <div className="space-y-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-stale hover:text-chalk transition-colors"
      >
        ← Back to Matchday
      </Link>

      {/* Competition-Themed Broadcast Match Hero */}
      <div className={`rounded-2xl overflow-hidden shadow-lg ${theme.heroClass}`}>
        <div className="px-5 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-bold uppercase tracking-wider ${theme.badgeClass}`}>
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: theme.dotColor }} />
            {match.competition}
          </span>
          <span className={`text-xs font-mono ${theme.heroSubClass}`}>
            {formatISTDateTime(match.match_date)}
            {match.venue ? ` · ${match.venue}` : ""}
          </span>
        </div>

        <div className="px-6 py-8 flex flex-col sm:flex-row items-center justify-center gap-6">
          <button
            type="button"
            onClick={() => setDrawerTeamId(match.home_team_id)}
            className="flex-1 flex flex-col sm:flex-row items-center sm:justify-end gap-4 text-center sm:text-right group cursor-pointer"
          >
            <div>
              <p className={`text-xs font-mono uppercase mb-1 ${theme.heroSubClass}`}>Home · View Form</p>
              <h1 className="text-2xl sm:text-3xl font-black text-white group-hover:underline">
                {match.home_team_name}
              </h1>
              {match.home_score !== null && (
                <p className={`text-4xl font-black mt-2 tabular-nums ${theme.accentTextClass}`}>{match.home_score}</p>
              )}
            </div>
            <TeamLogo
              src={match.home_logo}
              name={match.home_team_name}
              shortName={match.home_short}
              size="lg"
            />
          </button>

          <div className="px-4 py-2 rounded-xl bg-white/10 border border-white/15 font-mono text-sm font-bold text-white shrink-0">
            {match.status === "finished" ? "FT" : "VS"}
          </div>

          <button
            type="button"
            onClick={() => setDrawerTeamId(match.away_team_id)}
            className="flex-1 flex flex-col-reverse sm:flex-row items-center sm:justify-start gap-4 text-center sm:text-left group cursor-pointer"
          >
            <TeamLogo
              src={match.away_logo}
              name={match.away_team_name}
              shortName={match.away_short}
              size="lg"
            />
            <div>
              <p className={`text-xs font-mono uppercase mb-1 ${theme.heroSubClass}`}>Away · View Form</p>
              <h1 className="text-2xl sm:text-3xl font-black text-white group-hover:underline">
                {match.away_team_name}
              </h1>
              {match.away_score !== null && (
                <p className={`text-4xl font-black mt-2 tabular-nums ${theme.accentTextClass}`}>{match.away_score}</p>
              )}
            </div>
          </button>
        </div>

        {suggestion && (
          <div className="px-5 py-3 bg-black/25 border-t border-white/10 flex flex-wrap items-center justify-center gap-2.5 text-xs sm:text-sm">
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold border ${suggestion.tagClass}`}>
              {suggestion.tag}
            </span>
            <span className="text-white font-semibold">{suggestion.line}</span>
          </div>
        )}
      </div>

      {!prediction ? (
        <div className="dash-card p-12 text-center">
          <p className="text-sm font-semibold text-chalk">No prediction generated yet</p>
          <p className="text-xs text-stale mt-1">
            Predictions will appear here once the next data sync completes.
          </p>
        </div>
      ) : (
        <>
          {/* Match Verdict Banner */}
          <div className="dash-card p-5 sm:p-6 bg-gradient-to-r from-forest/60 via-panel to-panel border-forest2 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-leaf2">
                Match Verdict
              </span>
              {suggestion && (
                <span className={`text-xs font-mono font-bold px-2.5 py-0.5 rounded-full border ${suggestion.tagClass}`}>
                  {suggestion.tag}
                </span>
              )}
            </div>

            {suggestion && (
              <p className="text-sm font-semibold text-chalk bg-panel/80 px-3.5 py-2 rounded-lg border border-ghostline">
                {suggestion.line}
              </p>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xl sm:text-2xl font-black text-chalk">
                  {prediction.predicted_outcome === "home_win"
                    ? `${match.home_team_name} to Win`
                    : prediction.predicted_outcome === "away_win"
                    ? `${match.away_team_name} to Win`
                    : "Match Projected as a Draw"}
                </p>
                <p className="text-xs text-stale mt-0.5">
                  {Math.round(prediction.confidence * 100)}% outcome probability · Projected scoreline{" "}
                  <strong className="text-chalk">
                    {snapshot?.most_likely_score
                      ? `${snapshot.most_likely_score[0]}–${snapshot.most_likely_score[1]}`
                      : `${Math.round(prediction.predicted_home_score)}–${Math.round(prediction.predicted_away_score)}`}
                  </strong>
                </p>
              </div>

              {snapshot?.markets && (
                <div className="flex flex-wrap gap-2 text-xs font-mono">
                  <span className="px-2.5 py-1 rounded-lg bg-panel border border-ghostline text-chalk">
                    Goals:{" "}
                    <strong>
                      {snapshot.markets.over_2_5 >= 0.5
                        ? `Over 2.5 (${Math.round(snapshot.markets.over_2_5 * 100)}%)`
                        : `Under 2.5 (${Math.round(snapshot.markets.under_2_5 * 100)}%)`}
                    </strong>
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-panel border border-ghostline text-chalk">
                    BTTS:{" "}
                    <strong>
                      {snapshot.markets.btts_yes >= 0.5
                        ? `Yes (${Math.round(snapshot.markets.btts_yes * 100)}%)`
                        : `No (${Math.round(snapshot.markets.btts_no * 100)}%)`}
                    </strong>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 1X2 Probabilities & Scoreline */}
          <div className="dash-card p-5 sm:p-6 space-y-5">
            <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-stale">
              Outcome Probabilities
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  key: "home_win",
                  title: `${match.home_team_name} Win`,
                  pct: hPct,
                  color: "text-leaf2",
                  ring: "border-leaf bg-forest/60",
                },
                {
                  key: "draw",
                  title: "Draw",
                  pct: dPct,
                  color: "text-chalk",
                  ring: "border-chalk/40 bg-ink",
                },
                {
                  key: "away_win",
                  title: `${match.away_team_name} Win`,
                  pct: aPct,
                  color: "text-flame",
                  ring: "border-ember bg-amber-50/70",
                },
              ].map((item) => {
                const isPick = prediction.predicted_outcome === item.key;
                return (
                  <div
                    key={item.key}
                    className={`rounded-xl p-4 border transition-all ${
                      isPick ? `${item.ring} border-2` : "border-ghostline bg-ink/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-semibold text-stale truncate">
                        {item.title}
                      </span>
                      {isPick && (
                        <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full bg-chalk text-white">
                          Top Pick
                        </span>
                      )}
                    </div>
                    <span className={`text-3xl font-black ${item.color}`}>
                      {item.pct}%
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex rounded-full overflow-hidden h-2.5 bg-ink">
              <div className="prob-bar-home" style={{ width: `${hPct}%` }} />
              <div className="prob-bar-draw" style={{ width: `${dPct}%` }} />
              <div className="prob-bar-away" style={{ width: `${aPct}%` }} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-ghostline">
              <div>
                <p className="text-xs font-mono uppercase text-stale">Expected Goals</p>
                <p className="text-xl font-black font-mono text-chalk">
                  {prediction.predicted_home_score.toFixed(2)} – {prediction.predicted_away_score.toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-xs font-mono uppercase text-stale">Most Likely Score</p>
                <p className="text-xl font-black font-mono text-chalk">
                  {snapshot?.most_likely_score
                    ? `${snapshot.most_likely_score[0]} – ${snapshot.most_likely_score[1]}`
                    : `${Math.round(prediction.predicted_home_score)} – ${Math.round(
                        prediction.predicted_away_score
                      )}`}
                  {snapshot?.most_likely_score_prob ? (
                    <span className="text-xs font-normal text-stale ml-2">
                      ({Math.round(snapshot.most_likely_score_prob * 100)}%)
                    </span>
                  ) : null}
                </p>
              </div>
              <div>
                <p className="text-xs font-mono uppercase text-stale">Confidence</p>
                <p className="text-xl font-black font-mono text-chalk">
                  {Math.round(prediction.confidence * 100)}%
                </p>
              </div>
            </div>
          </div>

          {/* Why This Prediction (Explainability) */}
          {explain && (
            <div className="dash-card p-5 sm:p-6 space-y-6">
              <div>
                <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-stale">
                  Why This Prediction?
                </h2>
                <p className="text-xs text-stale mt-0.5">
                  The exact form, home/away splits, rest days, and head-to-head stats driving this call.
                </p>
              </div>

              {explain.drivers.length > 0 && (
                <ul className="space-y-2 bg-ink rounded-xl p-4 border border-ghostline">
                  {explain.drivers.map((d, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm text-chalk">
                      <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-leaf shrink-0" />
                      <span>{d}</span>
                    </li>
                  ))}
                </ul>
              )}

              {/* Side-by-Side Visual Comparison Bars */}
              <div className="rounded-xl p-4 bg-ink/50 border border-ghostline space-y-4">
                <div className="flex items-center justify-between text-xs font-mono font-bold">
                  <span className="text-leaf2">{match.home_team_name}</span>
                  <span className="text-stale uppercase">Head-to-Head Metrics</span>
                  <span className="text-flame">{match.away_team_name}</span>
                </div>
                {[
                  {
                    label: "Last 5 Form Pts",
                    hVal: explain.home_form.pts,
                    aVal: explain.away_form.pts,
                    hDisplay: `${explain.home_form.pts} pts`,
                    aDisplay: `${explain.away_form.pts} pts`,
                  },
                  {
                    label: "Goals Scored / Match",
                    hVal: explain.home_form.gf,
                    aVal: explain.away_form.gf,
                    hDisplay: explain.home_form.gf.toFixed(2),
                    aDisplay: explain.away_form.gf.toFixed(2),
                  },
                  {
                    label: "Venue Win Rate",
                    hVal: explain.splits.home_win_rate * 100,
                    aVal: explain.splits.away_win_rate * 100,
                    hDisplay: `${Math.round(explain.splits.home_win_rate * 100)}% (H)`,
                    aDisplay: `${Math.round(explain.splits.away_win_rate * 100)}% (A)`,
                  },
                ].map((row) => {
                  const sum = Math.max(row.hVal + row.aVal, 0.01);
                  const hShare = (row.hVal / sum) * 100;
                  return (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                        <span className="font-bold text-chalk">{row.hDisplay}</span>
                        <span className="text-stale">{row.label}</span>
                        <span className="font-bold text-chalk">{row.aDisplay}</span>
                      </div>
                      <div className="flex h-2 rounded-full overflow-hidden bg-panel border border-ghostline/60">
                        <div className="prob-bar-home" style={{ width: `${hShare}%` }} />
                        <div className="prob-bar-away flex-1" />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Recent Form Comparison */}
                <div className="rounded-xl p-4 bg-ink/70 border border-ghostline space-y-3">
                  <p className="text-xs font-mono font-bold uppercase text-stale">
                    Recent Form (Last 5 Matches)
                  </p>
                  {[
                    { team: match.home_team_name, f: explain.home_form, accent: "text-leaf2" },
                    { team: match.away_team_name, f: explain.away_form, accent: "text-flame" },
                  ].map((side) => (
                    <div key={side.team} className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-chalk truncate">{side.team}</p>
                        <p className="text-xs font-mono text-stale">
                          {side.f.w}W-{side.f.d}D-{side.f.l}L · {side.f.gf.toFixed(2)} GF / {side.f.ga.toFixed(2)} GA
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`text-lg font-black font-mono ${side.accent}`}>
                          {side.f.pts} pts
                        </span>
                        <p className="text-[11px] font-mono text-stale">
                          Last 10: {side.f.last10_pts} pts
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Venue Splits & Rest Days */}
                <div className="rounded-xl p-4 bg-ink/70 border border-ghostline space-y-3">
                  <p className="text-xs font-mono font-bold uppercase text-stale">
                    Home / Away Splits & Rest
                  </p>
                  <div className="flex items-center justify-between text-sm">
                    <div>
                      <p className="font-bold text-chalk">{match.home_team_name} (Home)</p>
                      <p className="text-xs font-mono text-stale">
                        {Math.round(explain.splits.home_win_rate * 100)}% win ·{" "}
                        {explain.splits.home_avg_gf.toFixed(2)} GF / {explain.splits.home_avg_ga.toFixed(2)} GA
                      </p>
                    </div>
                    <span className="text-xs font-mono px-2 py-1 rounded bg-panel border border-ghostline text-chalk">
                      {explain.rest_days.home >= 14 ? "14+ d rest" : `${explain.rest_days.home}d rest`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <div>
                      <p className="font-bold text-chalk">{match.away_team_name} (Away)</p>
                      <p className="text-xs font-mono text-stale">
                        {Math.round(explain.splits.away_win_rate * 100)}% win ·{" "}
                        {explain.splits.away_avg_gf.toFixed(2)} GF / {explain.splits.away_avg_ga.toFixed(2)} GA
                      </p>
                    </div>
                    <span className="text-xs font-mono px-2 py-1 rounded bg-panel border border-ghostline text-chalk">
                      {explain.rest_days.away >= 14 ? "14+ d rest" : `${explain.rest_days.away}d rest`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Head to Head */}
              <div className="rounded-xl p-4 bg-ink/70 border border-ghostline space-y-2.5">
                <div className="flex items-center justify-between text-xs font-mono text-stale">
                  <span className="font-bold uppercase">
                    Head-to-Head ({explain.h2h.matches} meetings)
                  </span>
                  <span>Avg {explain.h2h.avg_goals.toFixed(2)} goals/match</span>
                </div>
                {explain.h2h.matches > 0 ? (
                  <>
                    <div className="flex rounded-full overflow-hidden h-2 bg-panel">
                      <div
                        className="prob-bar-home"
                        style={{ width: `${(explain.h2h.home_wins / explain.h2h.matches) * 100}%` }}
                      />
                      <div
                        className="prob-bar-draw"
                        style={{ width: `${(explain.h2h.draws / explain.h2h.matches) * 100}%` }}
                      />
                      <div
                        className="prob-bar-away"
                        style={{ width: `${(explain.h2h.away_wins / explain.h2h.matches) * 100}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-xs font-mono text-chalk">
                      <span>{match.home_team_name}: {explain.h2h.home_wins}W</span>
                      <span>Draws: {explain.h2h.draws}</span>
                      <span>{match.away_team_name}: {explain.h2h.away_wins}W</span>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-stale">No prior H2H meetings in the dataset.</p>
                )}
              </div>
            </div>
          )}

          {/* Goals & Double Chance Breakdown */}
          {snapshot?.markets && (
            <div className="dash-card p-5 sm:p-6 space-y-4">
              <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-stale">
                Goals & Double Chance Outlook
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl p-4 bg-ink/70 border border-ghostline space-y-1.5">
                  <p className="text-xs font-mono uppercase text-stale">Total Goals 2.5</p>
                  <div className="flex justify-between text-sm font-mono">
                    <span>Over 2.5</span>
                    <strong className="text-leaf2">{Math.round(snapshot.markets.over_2_5 * 100)}%</strong>
                  </div>
                  <div className="flex justify-between text-sm font-mono">
                    <span>Under 2.5</span>
                    <strong className="text-chalk">{Math.round(snapshot.markets.under_2_5 * 100)}%</strong>
                  </div>
                </div>

                <div className="rounded-xl p-4 bg-ink/70 border border-ghostline space-y-1.5">
                  <p className="text-xs font-mono uppercase text-stale">Both Teams to Score</p>
                  <div className="flex justify-between text-sm font-mono">
                    <span>BTTS Yes</span>
                    <strong className="text-leaf2">{Math.round(snapshot.markets.btts_yes * 100)}%</strong>
                  </div>
                  <div className="flex justify-between text-sm font-mono">
                    <span>BTTS No</span>
                    <strong className="text-chalk">{Math.round(snapshot.markets.btts_no * 100)}%</strong>
                  </div>
                </div>

                <div className="rounded-xl p-4 bg-ink/70 border border-ghostline space-y-1.5">
                  <p className="text-xs font-mono uppercase text-stale">Double Chance</p>
                  <div className="flex justify-between text-xs font-mono">
                    <span>Home or Draw (1X)</span>
                    <strong className="text-chalk">{Math.round(snapshot.markets.dc_1x * 100)}%</strong>
                  </div>
                  <div className="flex justify-between text-xs font-mono">
                    <span>Draw or Away (X2)</span>
                    <strong className="text-chalk">{Math.round(snapshot.markets.dc_x2 * 100)}%</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Correct Score Probability Heatmap (0-0 to 4-4) */}
          {snapshot?.score_matrix && snapshot.score_matrix.length > 0 && (
            <div className="dash-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-stale">
                    Likely Scorelines
                  </h2>
                  <p className="text-xs text-stale mt-0.5">
                    Rows = {match.home_team_name} goals · Columns = {match.away_team_name} goals
                  </p>
                </div>
                {snapshot.most_likely_score && (
                  <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-forest text-leaf2 font-bold">
                    Top Score: {snapshot.most_likely_score[0]}–{snapshot.most_likely_score[1]} (
                    {Math.round((snapshot.most_likely_score_prob ?? 0) * 100)}%)
                  </span>
                )}
              </div>

              <div className="table-scroll">
                <table className="w-full text-xs font-mono border-collapse" style={{ minWidth: "360px" }}>
                  <thead>
                    <tr>
                      <th className="p-2 text-left text-stale">H \ A</th>
                      {[0, 1, 2, 3, 4].map((ag) => (
                        <th key={ag} className="p-2 text-center text-stale">
                          {ag}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.score_matrix.map((row, hg) => (
                      <tr key={hg}>
                        <td className="p-2 font-bold text-stale">{hg}</td>
                        {row.map((prob, ag) => {
                          const pct = prob * 100;
                          const isModal =
                            snapshot.most_likely_score &&
                            snapshot.most_likely_score[0] === hg &&
                            snapshot.most_likely_score[1] === ag;
                          const alpha = Math.min(0.85, Math.max(0.05, prob * 5.5));
                          return (
                            <td key={ag} className="p-1">
                              <div
                                className={`rounded-lg py-2 px-1 text-center border ${
                                  isModal
                                    ? "border-leaf2 ring-2 ring-leaf/30 font-black text-chalk"
                                    : "border-ghostline/60 text-chalk"
                                }`}
                                style={{
                                  backgroundColor: `rgba(18, 148, 86, ${alpha.toFixed(2)})`,
                                  color: alpha > 0.48 ? "#FFFFFF" : undefined,
                                }}
                              >
                                {pct.toFixed(1)}%
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Player Props */}
          <div className="dash-card overflow-hidden">
            <div className="px-5 py-4 border-b border-ghostline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-stale">
                  Player Outlook ({filteredProps.length})
                </h2>
                <p className="text-xs text-stale mt-0.5">
                  Probability for each player to score, assist, or register a shot on target
                </p>
              </div>
              {playerPredictions.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={teamFilter}
                    onChange={(e) => setTeamFilter(e.target.value as "all" | "home" | "away")}
                    className="text-xs font-semibold"
                    aria-label="Filter by team"
                  >
                    <option value="all">Both Teams</option>
                    <option value="home">{match.home_team_name}</option>
                    <option value="away">{match.away_team_name}</option>
                  </select>
                  <select
                    value={posFilter}
                    onChange={(e) => setPosFilter(e.target.value)}
                    className="text-xs font-semibold"
                    aria-label="Filter by position"
                  >
                    <option value="All">All Positions</option>
                    <option value="Forward">Forwards</option>
                    <option value="Midfielder">Midfielders</option>
                    <option value="Defender">Defenders</option>
                  </select>
                  <select
                    value={propSort}
                    onChange={(e) => setPropSort(e.target.value as "goal" | "assist" | "sot")}
                    className="text-xs font-semibold"
                    aria-label="Sort player props"
                  >
                    <option value="goal">Sort: Goal %</option>
                    <option value="assist">Sort: Assist %</option>
                    <option value="sot">Sort: SOT %</option>
                  </select>
                </div>
              )}
            </div>

            {filteredProps.length === 0 ? (
              <div className="p-8 text-center text-xs text-stale">
                No player projections available for this match yet.
              </div>
            ) : (
              <div className="table-scroll">
                <table className="w-full text-sm" style={{ minWidth: "560px" }}>
                  <thead>
                    <tr className="bg-ink border-b border-ghostline text-left text-xs font-mono uppercase text-stale">
                      <th className="px-4 py-3">Player</th>
                      <th className="px-4 py-3">Team</th>
                      <th className="px-4 py-3">Pos</th>
                      <th className="px-4 py-3">Goal %</th>
                      <th className="px-4 py-3">Assist %</th>
                      <th className="px-4 py-3">SOT %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProps.map((pp, i) => (
                      <tr
                        key={pp.id}
                        className={i % 2 === 0 ? "bg-panel" : "bg-ink/50"}
                      >
                        <td className="px-4 py-3 font-semibold text-chalk">{pp.player_name}</td>
                        <td className="px-4 py-3 text-xs text-stale">{pp.team_name ?? "—"}</td>
                        <td className="px-4 py-3 text-xs font-mono text-stale">{pp.position ?? "—"}</td>
                        <td className="px-4 py-3 font-mono font-bold text-leaf2">
                          {Math.round(pp.goal_prob * 100)}%
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-chalk">
                          {Math.round(pp.assist_prob * 100)}%
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-flame">
                          {Math.round(pp.shots_on_target_prob * 100)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
      <TeamDrawer teamId={drawerTeamId} onClose={() => setDrawerTeamId(null)} />
    </div>
  );
}
