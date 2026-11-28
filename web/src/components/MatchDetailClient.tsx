"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type {
  BetLogRow,
  ExplainData,
  FeatureSnapshot,
  PlayerPropRow,
} from "@/lib/queries";
import { TeamLogo } from "@/components/TeamLogo";
import { TeamDrawer } from "@/components/TeamDrawer";
import { formatISTDateTime } from "@/lib/time";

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
  odds_home: number | null;
  odds_draw: number | null;
  odds_away: number | null;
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

function fairOdd(prob: number): string {
  if (!prob || prob <= 0) return "—";
  return (1 / prob).toFixed(2);
}

export function MatchDetailClient({
  match,
  prediction,
  playerPredictions,
  initialBets = [],
}: {
  match: MatchData;
  prediction: PredictionData | null;
  playerPredictions: PlayerPropRow[];
  initialBets?: BetLogRow[];
}) {
  // Odds editor state
  const [oddsH, setOddsH] = useState(match.odds_home?.toString() ?? "");
  const [oddsD, setOddsD] = useState(match.odds_draw?.toString() ?? "");
  const [oddsA, setOddsA] = useState(match.odds_away?.toString() ?? "");
  const [bankroll, setBankroll] = useState("10000");
  const [savingOdds, setSavingOdds] = useState(false);
  const [oddsMessage, setOddsMessage] = useState<string | null>(null);

  // Bet log state
  const [bets, setBets] = useState<BetLogRow[]>(initialBets);
  const [betMarket, setBetMarket] = useState("1X2");
  const [betPick, setBetPick] = useState(
    prediction?.predicted_outcome === "home_win"
      ? `${match.home_team_name} Win`
      : prediction?.predicted_outcome === "away_win"
      ? `${match.away_team_name} Win`
      : "Draw"
  );
  const [betOdds, setBetOdds] = useState("2.00");
  const [betStake, setBetStake] = useState("100");
  const [betNotes, setBetNotes] = useState("");
  const [savingBet, setSavingBet] = useState(false);
  const [betMessage, setBetMessage] = useState<string | null>(null);

  // Player props filters
  const [teamFilter, setTeamFilter] = useState<"all" | "home" | "away">("all");
  const [posFilter, setPosFilter] = useState<string>("All");
  const [propSort, setPropSort] = useState<"goal" | "assist" | "sot">("goal");
  const [drawerTeamId, setDrawerTeamId] = useState<string | null>(null);

  const snapshot = prediction?.feature_snapshot ?? null;
  const explain = synthesizeExplain(snapshot);

  const hPct = prediction ? Math.round(prediction.home_win_prob * 100) : 0;
  const dPct = prediction ? Math.round(prediction.draw_prob * 100) : 0;
  const aPct = prediction ? Math.round(prediction.away_win_prob * 100) : 0;

  // Market edge calculation from current input values
  const marketEdge = useMemo(() => {
    if (!prediction) return null;
    const h = parseFloat(oddsH);
    const d = parseFloat(oddsD);
    const a = parseFloat(oddsA);
    if (!Number.isFinite(h) || !Number.isFinite(d) || !Number.isFinite(a) || h <= 1 || d <= 1 || a <= 1) {
      return null;
    }
    const invSum = 1 / h + 1 / d + 1 / a;
    const mktH = (1 / h) / invSum;
    const mktD = (1 / d) / invSum;
    const mktA = (1 / a) / invSum;
    const overround = (invSum - 1) * 100;
    const br = parseFloat(bankroll) || 0;
    const kellyStake = (prob: number, decOdd: number) => {
      const b = decOdd - 1;
      if (b <= 0) return 0;
      const fullK = (prob * decOdd - 1) / b;
      if (fullK <= 0) return 0;
      const quarterK = Math.min(0.05, fullK * 0.25);
      return Math.round(br * quarterK);
    };
    return {
      overround,
      rows: [
        {
          label: match.home_team_name,
          code: "1 (Home)",
          modelProb: prediction.home_win_prob * 100,
          mktProb: mktH * 100,
          bookOdd: h,
          fairOdd: 1 / Math.max(prediction.home_win_prob, 1e-4),
          edge: (prediction.home_win_prob - mktH) * 100,
          suggestedStake: kellyStake(prediction.home_win_prob, h),
        },
        {
          label: "Draw",
          code: "X (Draw)",
          modelProb: prediction.draw_prob * 100,
          mktProb: mktD * 100,
          bookOdd: d,
          fairOdd: 1 / Math.max(prediction.draw_prob, 1e-4),
          edge: (prediction.draw_prob - mktD) * 100,
          suggestedStake: kellyStake(prediction.draw_prob, d),
        },
        {
          label: match.away_team_name,
          code: "2 (Away)",
          modelProb: prediction.away_win_prob * 100,
          mktProb: mktA * 100,
          bookOdd: a,
          fairOdd: 1 / Math.max(prediction.away_win_prob, 1e-4),
          edge: (prediction.away_win_prob - mktA) * 100,
          suggestedStake: kellyStake(prediction.away_win_prob, a),
        },
      ],
    };
  }, [oddsH, oddsD, oddsA, bankroll, prediction, match.home_team_name, match.away_team_name]);

  async function handleSaveOdds(e: React.FormEvent) {
    e.preventDefault();
    setSavingOdds(true);
    setOddsMessage(null);
    try {
      const res = await fetch(`/api/matches/${match.id}/odds`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          odds_home: oddsH.trim() === "" ? null : Number(oddsH),
          odds_draw: oddsD.trim() === "" ? null : Number(oddsD),
          odds_away: oddsA.trim() === "" ? null : Number(oddsA),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOddsMessage(data.error || "Failed to save odds");
      } else {
        setOddsMessage("Saved bookmaker odds");
      }
    } catch {
      setOddsMessage("Network error saving odds");
    } finally {
      setSavingOdds(false);
    }
  }

  async function handleLogBet(e: React.FormEvent) {
    e.preventDefault();
    setSavingBet(true);
    setBetMessage(null);
    try {
      const res = await fetch("/api/bets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          match_id: match.id,
          market: betMarket,
          pick: betPick,
          odds: Number(betOdds),
          stake: Number(betStake),
          notes: betNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBetMessage(data.error || "Failed to log bet");
      } else {
        setBets((prev) => [data.bet, ...prev]);
        setBetNotes("");
        setBetMessage("Bet logged to Track Record");
      }
    } catch {
      setBetMessage("Network error logging bet");
    } finally {
      setSavingBet(false);
    }
  }

  async function handleSettleBet(id: string, status: "won" | "lost" | "void") {
    const res = await fetch("/api/bets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      const data = await res.json();
      setBets((prev) => prev.map((b) => (b.id === id ? data.bet : b)));
    }
  }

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

  const isLaLiga = match.competition.toLowerCase().includes("la liga");
  const isUCL = match.competition.toLowerCase().includes("ucl") || match.competition.toLowerCase().includes("champions");

  return (
    <div className="space-y-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-stale hover:text-chalk transition-colors"
      >
        ← Back to Matchday Hub
      </Link>

      {/* Match Hero */}
      <div className="dash-card overflow-hidden">
        <div className="px-5 py-3 bg-ink border-b border-ghostline flex flex-wrap items-center justify-between gap-2">
          <span
            className={`comp-badge ${
              isLaLiga ? "comp-badge-laliga" : isUCL ? "comp-badge-ucl" : "comp-badge-default"
            }`}
          >
            {match.competition}
          </span>
          <span className="text-xs font-mono text-stale">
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
              <p className="text-xs font-mono uppercase text-stale mb-1">Home · View Form</p>
              <h1 className="text-2xl sm:text-3xl font-black text-chalk group-hover:text-leaf2 transition-colors">
                {match.home_team_name}
              </h1>
              {match.home_score !== null && (
                <p className="text-4xl font-black text-leaf2 mt-2">{match.home_score}</p>
              )}
            </div>
            <TeamLogo
              src={match.home_logo}
              name={match.home_team_name}
              shortName={match.home_short}
              size="lg"
            />
          </button>

          <div className="px-4 py-2 rounded-xl bg-ink border border-ghostline font-mono text-sm font-bold text-stale">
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
              <p className="text-xs font-mono uppercase text-stale mb-1">Away · View Form</p>
              <h1 className="text-2xl sm:text-3xl font-black text-chalk group-hover:text-leaf2 transition-colors">
                {match.away_team_name}
              </h1>
              {match.away_score !== null && (
                <p className="text-4xl font-black text-leaf2 mt-2">{match.away_score}</p>
              )}
            </div>
          </button>
        </div>
      </div>

      {!prediction ? (
        <div className="dash-card p-12 text-center">
          <p className="text-sm font-semibold text-chalk">No prediction generated yet</p>
          <p className="text-xs text-stale mt-1">
            Run the pipeline to compute probabilities and explainability for this fixture.
          </p>
        </div>
      ) : (
        <>
          {/* Bettor Verdict Banner */}
          <div className="dash-card p-5 sm:p-6 bg-gradient-to-r from-forest/60 via-panel to-panel border-forest2 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-leaf2">
                Match Verdict & Best Angles
              </span>
              <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-panel border border-forest2 text-chalk">
                {Math.round(prediction.confidence * 100) >= 58
                  ? "Strong Lean"
                  : Math.round(prediction.confidence * 100) >= 45
                  ? "Moderate Lean"
                  : "Tight / High Risk"}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xl sm:text-2xl font-black text-chalk">
                  {prediction.predicted_outcome === "home_win"
                    ? `Back ${match.home_team_name} to Win`
                    : prediction.predicted_outcome === "away_win"
                    ? `Back ${match.away_team_name} to Win`
                    : "Back the Draw"}
                </p>
                <p className="text-xs text-stale mt-0.5">
                  {Math.round(prediction.confidence * 100)}% win chance · Fair odds{" "}
                  <strong className="text-chalk">
                    @{fairOdd(prediction.confidence)}
                  </strong>{" "}
                  (take anything higher for positive value)
                </p>
              </div>

              {snapshot?.markets && (
                <div className="flex flex-wrap gap-2 text-xs font-mono">
                  <span className="px-2.5 py-1 rounded-lg bg-panel border border-ghostline text-chalk">
                    Safe:{" "}
                    <strong>
                      {snapshot.markets.dc_1x >= snapshot.markets.dc_x2
                        ? `1X (${Math.round(snapshot.markets.dc_1x * 100)}%)`
                        : `X2 (${Math.round(snapshot.markets.dc_x2 * 100)}%)`}
                    </strong>
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-panel border border-ghostline text-chalk">
                    Goals:{" "}
                    <strong>
                      {snapshot.markets.over_2_5 >= 0.5
                        ? `Over 2.5 (${Math.round(snapshot.markets.over_2_5 * 100)}%)`
                        : `Under 2.5 (${Math.round(snapshot.markets.under_2_5 * 100)}%)`}
                    </strong>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 1X2 Probabilities & Scoreline */}
          <div className="dash-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-stale">
                Win / Draw / Away Breakdown
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  key: "home_win",
                  title: `${match.home_team_name} Win`,
                  pct: hPct,
                  odd: fairOdd(prediction.home_win_prob),
                  color: "text-leaf2",
                  ring: "border-leaf bg-forest/60",
                },
                {
                  key: "draw",
                  title: "Draw",
                  pct: dPct,
                  odd: fairOdd(prediction.draw_prob),
                  color: "text-chalk",
                  ring: "border-chalk/40 bg-ink",
                },
                {
                  key: "away_win",
                  title: `${match.away_team_name} Win`,
                  pct: aPct,
                  odd: fairOdd(prediction.away_win_prob),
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
                          Model Pick
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className={`text-3xl font-black ${item.color}`}>
                        {item.pct}%
                      </span>
                      <span className="text-xs font-mono text-stale">
                        Fair @{item.odd}
                      </span>
                    </div>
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
                <p className="text-xs font-mono uppercase text-stale">Expected Goals (xG)</p>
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
                <p className="text-xs font-mono uppercase text-stale">Top Outcome Prob</p>
                <p className="text-xl font-black font-mono text-chalk">
                  {Math.round(prediction.confidence * 100)}%
                </p>
              </div>
            </div>
          </div>

          {/* Goals & Double Chance Markets */}
          {snapshot?.markets && (
            <div className="dash-card p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-stale">
                  Goals & Double Chance Markets
                </h2>
                <p className="text-xs text-stale mt-0.5">
                  Fair probabilities and minimum odds needed to beat the market.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl p-4 bg-ink/70 border border-ghostline space-y-1.5">
                  <p className="text-xs font-mono uppercase text-stale">Total Goals 2.5</p>
                  <div className="flex justify-between text-sm font-mono">
                    <span>Over 2.5</span>
                    <strong className="text-leaf2">
                      {Math.round(snapshot.markets.over_2_5 * 100)}% (@{fairOdd(snapshot.markets.over_2_5)})
                    </strong>
                  </div>
                  <div className="flex justify-between text-sm font-mono">
                    <span>Under 2.5</span>
                    <strong className="text-chalk">
                      {Math.round(snapshot.markets.under_2_5 * 100)}% (@{fairOdd(snapshot.markets.under_2_5)})
                    </strong>
                  </div>
                </div>

                <div className="rounded-xl p-4 bg-ink/70 border border-ghostline space-y-1.5">
                  <p className="text-xs font-mono uppercase text-stale">Both Teams to Score</p>
                  <div className="flex justify-between text-sm font-mono">
                    <span>BTTS Yes</span>
                    <strong className="text-leaf2">
                      {Math.round(snapshot.markets.btts_yes * 100)}% (@{fairOdd(snapshot.markets.btts_yes)})
                    </strong>
                  </div>
                  <div className="flex justify-between text-sm font-mono">
                    <span>BTTS No</span>
                    <strong className="text-chalk">
                      {Math.round(snapshot.markets.btts_no * 100)}% (@{fairOdd(snapshot.markets.btts_no)})
                    </strong>
                  </div>
                </div>

                <div className="rounded-xl p-4 bg-ink/70 border border-ghostline space-y-1.5">
                  <p className="text-xs font-mono uppercase text-stale">Double Chance</p>
                  <div className="flex justify-between text-xs font-mono">
                    <span>1X (Home/Draw)</span>
                    <strong className="text-chalk">
                      {Math.round(snapshot.markets.dc_1x * 100)}% (@{fairOdd(snapshot.markets.dc_1x)})
                    </strong>
                  </div>
                  <div className="flex justify-between text-xs font-mono">
                    <span>X2 (Draw/Away)</span>
                    <strong className="text-chalk">
                      {Math.round(snapshot.markets.dc_x2 * 100)}% (@{fairOdd(snapshot.markets.dc_x2)})
                    </strong>
                  </div>
                  <div className="flex justify-between text-xs font-mono">
                    <span>12 (No Draw)</span>
                    <strong className="text-chalk">
                      {Math.round(snapshot.markets.dc_12 * 100)}% (@{fairOdd(snapshot.markets.dc_12)})
                    </strong>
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
                    Correct Score Heatmap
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

          {/* Bookmaker Odds vs Model (Value / Edge) */}
          <div className="dash-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-stale">
                  Market Odds vs. Model Edge
                </h2>
                <p className="text-xs text-stale mt-0.5">
                  Enter current bookmaker decimal odds to de-vig the market and measure model edge.
                </p>
              </div>
              {marketEdge && (
                <span className="text-xs font-mono text-stale">
                  Bookmaker overround: {marketEdge.overround.toFixed(1)}%
                </span>
              )}
            </div>

            <form onSubmit={handleSaveOdds} className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-xs font-mono text-stale mb-1">Home (1)</label>
                <input
                  type="number"
                  step="0.01"
                  min="1.01"
                  placeholder="e.g. 2.10"
                  value={oddsH}
                  onChange={(e) => setOddsH(e.target.value)}
                  className="w-full text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-mono text-stale mb-1">Draw (X)</label>
                <input
                  type="number"
                  step="0.01"
                  min="1.01"
                  placeholder="e.g. 3.40"
                  value={oddsD}
                  onChange={(e) => setOddsD(e.target.value)}
                  className="w-full text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-mono text-stale mb-1">Away (2)</label>
                <input
                  type="number"
                  step="0.01"
                  min="1.01"
                  placeholder="e.g. 3.60"
                  value={oddsA}
                  onChange={(e) => setOddsA(e.target.value)}
                  className="w-full text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-mono text-stale mb-1">Bankroll</label>
                <input
                  type="number"
                  step="100"
                  min="10"
                  value={bankroll}
                  onChange={(e) => setBankroll(e.target.value)}
                  className="w-full text-sm font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={savingOdds}
                className="px-4 py-2 rounded-lg bg-chalk text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer col-span-2 sm:col-span-1"
              >
                {savingOdds ? "Saving..." : "Save Odds"}
              </button>
            </form>
            {oddsMessage && (
              <p className="text-xs font-mono text-leaf2">{oddsMessage}</p>
            )}

            {marketEdge && (
              <div className="table-scroll pt-2">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-ghostline text-left text-xs font-mono uppercase text-stale">
                      <th className="py-2 pr-4">Outcome</th>
                      <th className="py-2 px-3">Book Odds</th>
                      <th className="py-2 px-3">Book %</th>
                      <th className="py-2 px-3">Our %</th>
                      <th className="py-2 px-3">Fair Odds</th>
                      <th className="py-2 px-3 text-right">Value Edge</th>
                      <th className="py-2 pl-3 text-right">Suggested Stake</th>
                    </tr>
                  </thead>
                  <tbody>
                    {marketEdge.rows.map((r) => (
                      <tr key={r.code} className="border-b border-ghostline/60 last:border-0">
                        <td className="py-2.5 pr-4 font-semibold text-chalk">{r.code}</td>
                        <td className="py-2.5 px-3 font-mono">{r.bookOdd.toFixed(2)}</td>
                        <td className="py-2.5 px-3 font-mono text-stale">{r.mktProb.toFixed(1)}%</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-chalk">{r.modelProb.toFixed(1)}%</td>
                        <td className="py-2.5 px-3 font-mono text-stale">{r.fairOdd.toFixed(2)}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold">
                          <span className={r.edge > 0 ? "text-leaf2" : "text-danger2"}>
                            {r.edge > 0 ? `+${r.edge.toFixed(1)}%` : `${r.edge.toFixed(1)}%`}
                          </span>
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono font-bold text-chalk">
                          {r.suggestedStake > 0 ? r.suggestedStake : "Pass"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Personal Bet / Pick Slip */}
          <div className="dash-card p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-stale">
                Log Personal Pick / Bet
              </h2>
              <p className="text-xs text-stale mt-0.5">
                Track your stake, odds taken, and ROI alongside model accuracy.
              </p>
            </div>
            <form onSubmit={handleLogBet} className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-xs font-mono text-stale mb-1">Market</label>
                <select
                  value={betMarket}
                  onChange={(e) => setBetMarket(e.target.value)}
                  className="w-full text-sm"
                >
                  <option value="1X2">1X2</option>
                  <option value="O/U 2.5">O/U 2.5</option>
                  <option value="BTTS">BTTS</option>
                  <option value="Double Chance">Double Chance</option>
                  <option value="Player Prop">Player Prop</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-mono text-stale mb-1">Pick</label>
                <input
                  type="text"
                  value={betPick}
                  onChange={(e) => setBetPick(e.target.value)}
                  className="w-full text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-mono text-stale mb-1">Odds</label>
                <input
                  type="number"
                  step="0.01"
                  min="1.01"
                  value={betOdds}
                  onChange={(e) => setBetOdds(e.target.value)}
                  className="w-full text-sm font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-mono text-stale mb-1">Stake</label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={betStake}
                  onChange={(e) => setBetStake(e.target.value)}
                  className="w-full text-sm font-mono"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={savingBet}
                className="px-4 py-2 rounded-lg bg-leaf text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {savingBet ? "Logging..." : "Log Pick"}
              </button>
            </form>
            {betMessage && <p className="text-xs font-mono text-leaf2">{betMessage}</p>}

            {bets.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-ghostline">
                {bets.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono p-3 rounded-lg bg-ink border border-ghostline"
                  >
                    <div>
                      <strong className="text-chalk">{b.market} · {b.pick}</strong>{" "}
                      <span className="text-stale">@{Number(b.odds).toFixed(2)} · Stake {Number(b.stake).toFixed(0)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="uppercase font-bold text-chalk">{b.status}</span>
                      {b.status === "pending" && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSettleBet(b.id, "won")}
                            className="px-2 py-0.5 rounded bg-forest text-leaf2 font-bold cursor-pointer"
                          >
                            Won
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSettleBet(b.id, "lost")}
                            className="px-2 py-0.5 rounded bg-red-50 text-danger2 font-bold cursor-pointer"
                          >
                            Lost
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Why This Prediction (Explainability) */}
          {explain && (
            <div className="dash-card p-5 sm:p-6 space-y-6">
              <div>
                <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-stale">
                  Match Insights & Form
                </h2>
                <p className="text-xs text-stale mt-0.5">
                  Recent form, home/away splits, rest days, and head-to-head history behind this call.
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
                          L10: {side.f.last10_pts} pts
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Venue Splits & Rest Days */}
                <div className="rounded-xl p-4 bg-ink/70 border border-ghostline space-y-3">
                  <p className="text-xs font-mono font-bold uppercase text-stale">
                    Venue Splits & Recovery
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
                  <p className="text-xs text-stale">No prior H2H meetings in the historical dataset.</p>
                )}
              </div>
            </div>
          )}

          {/* Player Props */}
          <div className="dash-card overflow-hidden">
            <div className="px-5 py-4 border-b border-ghostline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-stale">
                  Player Props ({filteredProps.length})
                </h2>
                <p className="text-xs text-stale mt-0.5">
                  xG-share Poisson probabilities for Goal, Assist, and 1+ Shot on Target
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
                No player props available for this match yet.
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
