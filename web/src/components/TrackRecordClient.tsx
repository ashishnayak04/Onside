"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { TrackRecordRow } from "@/lib/queries";
import { formatISTShortDate } from "@/lib/time";

interface TrackStats {
  total: number;
  correct: number;
  accuracy: number;
  avg_confidence: number;
  draw_calls: number;
  by_competition: { competition: string; total: number; correct: number; accuracy: number }[];
}

const FILTERS = ["All", "La Liga", "UCL", "Hits", "Misses"] as const;
type Filter = (typeof FILTERS)[number];

function outcomeLabel(o: string | null): string {
  if (o === "home_win") return "Home";
  if (o === "away_win") return "Away";
  if (o === "draw") return "Draw";
  return o ?? "—";
}

export function TrackRecordClient({
  records,
  stats,
}: {
  records: TrackRecordRow[];
  stats: TrackStats;
}) {
  const [filter, setFilter] = useState<Filter>("All");
  const [search, setSearch] = useState("");

  const trendPoints = useMemo(() => {
    const ordered = [...records]
      .filter((r) => r.was_correct !== null)
      .reverse();
    let hits = 0;
    return ordered.map((r, i) => {
      if (r.was_correct) hits += 1;
      const acc = (hits / (i + 1)) * 100;
      return { idx: i + 1, acc };
    });
  }, [records]);

  const calibrationBuckets = useMemo(() => {
    const defs = [
      { label: "30–40%", min: 0.3, max: 0.4 },
      { label: "40–50%", min: 0.4, max: 0.5 },
      { label: "50–60%", min: 0.5, max: 0.6 },
      { label: "60–70%", min: 0.6, max: 0.7 },
      { label: "70%+", min: 0.7, max: 1.01 },
    ];
    return defs.map((d) => {
      const items = records.filter(
        (r) =>
          r.confidence !== null &&
          r.was_correct !== null &&
          r.confidence >= d.min &&
          r.confidence < d.max
      );
      const predAvg =
        items.length > 0
          ? (items.reduce((s, r) => s + (r.confidence ?? 0), 0) / items.length) * 100
          : (d.min + Math.min(d.max, 0.85)) * 50;
      const actualRate =
        items.length > 0
          ? (items.filter((r) => r.was_correct).length / items.length) * 100
          : 0;
      return { ...d, count: items.length, predAvg, actualRate };
    });
  }, [records]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (filter === "La Liga") {
        const c = r.competition.toLowerCase();
        if (!c.includes("la liga") && !c.includes("laliga")) return false;
      } else if (filter === "UCL") {
        const c = r.competition.toLowerCase();
        if (!c.includes("ucl") && !c.includes("champions")) return false;
      } else if (filter === "Hits" && r.was_correct !== true) {
        return false;
      } else if (filter === "Misses" && r.was_correct !== false) {
        return false;
      }
      if (q) {
        const hay = `${r.home_team_name} ${r.away_team_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, filter, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-leaf2 font-semibold mb-1">
            Verified Performance
          </p>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-chalk">
            Track Record<span className="text-ember">.</span>
          </h1>
          <p className="text-sm text-stale mt-1">
            Every published prediction scored against actual match outcomes — no cherry-picking.
          </p>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="dash-card p-4">
          <p className="text-xs font-mono uppercase text-stale">Tracked Matches</p>
          <p className="text-3xl font-black text-chalk mt-1">{stats.total}</p>
          <p className="text-xs text-stale mt-1">{stats.correct} correct calls</p>
        </div>
        <div className="dash-card p-4">
          <p className="text-xs font-mono uppercase text-stale">Hit Rate</p>
          <p className="text-3xl font-black text-leaf2 mt-1">
            {stats.total > 0 ? `${stats.accuracy}%` : "—"}
          </p>
          <p className="text-xs text-stale mt-1">top-pick outcome accuracy</p>
        </div>
        <div className="dash-card p-4">
          <p className="text-xs font-mono uppercase text-stale">Avg Confidence</p>
          <p className="text-3xl font-black text-chalk mt-1">
            {stats.avg_confidence > 0 ? `${stats.avg_confidence}%` : "—"}
          </p>
          <p className="text-xs text-stale mt-1">mean predicted top prob</p>
        </div>
        <div className="dash-card p-4">
          <p className="text-xs font-mono uppercase text-stale">Draw Calls</p>
          <p className="text-3xl font-black text-flame mt-1">{stats.draw_calls}</p>
          <p className="text-xs text-stale mt-1">
            {stats.total > 0 ? `${Math.round((stats.draw_calls / stats.total) * 100)}% of calls` : "—"}
          </p>
        </div>
      </div>

      {/* Competition Split */}
      {stats.by_competition.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {stats.by_competition.map((c) => (
            <div key={c.competition} className="dash-card p-4 flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-chalk">{c.competition}</p>
                <p className="text-xs font-mono text-stale">
                  {c.correct} of {c.total} correct
                </p>
              </div>
              <span className="text-2xl font-black font-mono text-leaf2">{c.accuracy}%</span>
            </div>
          ))}
        </div>
      )}

      {/* Visual Accuracy Trend & Calibration Charts */}
      {trendPoints.length >= 2 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="dash-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-stale">
                Cumulative Accuracy Trend
              </h2>
              <span className="text-xs font-mono text-leaf2 font-bold">
                {trendPoints[trendPoints.length - 1]?.acc.toFixed(1)}% current
              </span>
            </div>
            <svg viewBox="0 0 320 110" className="w-full h-28 overflow-visible">
              <line x1="0" y1="55" x2="320" y2="55" stroke="rgba(14,20,16,0.12)" strokeDasharray="4 4" />
              <polyline
                fill="none"
                stroke="#129456"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={trendPoints
                  .map((pt, i) => {
                    const x = (i / Math.max(trendPoints.length - 1, 1)) * 316 + 2;
                    const y = 104 - (Math.min(100, Math.max(0, pt.acc)) / 100) * 98;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(" ")}
              />
            </svg>
            <div className="flex justify-between text-[11px] font-mono text-stale">
              <span>Match #1</span>
              <span>50% baseline</span>
              <span>Match #{trendPoints.length}</span>
            </div>
          </div>

          <div className="dash-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-stale">
                Confidence Calibration (Predicted vs Actual)
              </h2>
              <span className="text-xs font-mono text-stale">By top-pick bucket</span>
            </div>
            <div className="space-y-2.5">
              {calibrationBuckets.map((b) => (
                <div key={b.label} className="space-y-1">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-chalk font-semibold">
                      {b.label} <span className="text-stale font-normal">(n={b.count})</span>
                    </span>
                    <span className="text-stale">
                      Pred {b.predAvg.toFixed(0)}% · Actual{" "}
                      <strong className="text-leaf2">{b.count > 0 ? `${b.actualRate.toFixed(0)}%` : "—"}</strong>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-ink overflow-hidden relative">
                    <div
                      className="h-full bg-leaf rounded-full"
                      style={{ width: `${b.count > 0 ? Math.min(100, b.actualRate) : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="dash-card p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`filter-chip${filter === f ? " active" : ""}`}
            >
              {f}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search team..."
          className="text-sm w-full sm:w-56"
        />
      </div>

      {/* Results Table */}
      <div className="dash-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-ghostline flex items-center justify-between">
          <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-stale">
            Logged Results ({filtered.length})
          </h2>
          <span className="text-xs text-stale">Click any match for full breakdown</span>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-stale">
            No tracked matches match the current filter.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="w-full text-sm" style={{ minWidth: "680px" }}>
              <thead>
                <tr className="bg-ink border-b border-ghostline text-left text-xs font-mono uppercase text-stale">
                  <th className="px-4 py-3">Match</th>
                  <th className="px-4 py-3">Comp</th>
                  <th className="px-4 py-3">Probs (H/D/A)</th>
                  <th className="px-4 py-3">Predicted</th>
                  <th className="px-4 py-3">Actual</th>
                  <th className="px-4 py-3 text-right">Result</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r, i) => {
                  const probsStr =
                    r.home_win_prob !== null && r.draw_prob !== null && r.away_win_prob !== null
                      ? `${Math.round(r.home_win_prob * 100)} / ${Math.round(r.draw_prob * 100)} / ${Math.round(r.away_win_prob * 100)}`
                      : "—";
                  return (
                    <tr
                      key={r.id}
                      className={`${
                        i % 2 === 0 ? "bg-panel" : "bg-ink/40"
                      } hover:bg-forest/30 transition-colors`}
                    >
                      <td className="px-4 py-3">
                        <Link
                          href={`/matches/${r.match_id}`}
                          className="font-semibold text-chalk hover:text-leaf2 transition-colors"
                        >
                          {r.home_team_name} vs {r.away_team_name}
                        </Link>
                        <p className="text-xs font-mono text-stale">
                          {formatISTShortDate(r.match_date)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-stale">{r.competition}</td>
                      <td className="px-4 py-3 font-mono text-xs text-stale">{probsStr}</td>
                      <td className="px-4 py-3 font-mono text-xs">
                        <span className="font-bold text-chalk">
                          {outcomeLabel(r.predicted_outcome)}
                        </span>
                        {r.predicted_home_score !== null && r.predicted_away_score !== null && (
                          <span className="text-stale ml-1.5">
                            ({r.predicted_home_score.toFixed(1)}–{r.predicted_away_score.toFixed(1)})
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        <span className="font-bold text-chalk">
                          {outcomeLabel(r.actual_outcome)}
                        </span>
                        {r.actual_home_score !== null && r.actual_away_score !== null && (
                          <span className="text-stale ml-1.5">
                            ({r.actual_home_score}–{r.actual_away_score})
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {r.was_correct === true ? (
                          <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-forest text-leaf2">
                            HIT
                          </span>
                        ) : r.was_correct === false ? (
                          <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-red-50 text-danger2">
                            MISS
                          </span>
                        ) : (
                          <span className="text-xs font-mono text-stale">PENDING</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
