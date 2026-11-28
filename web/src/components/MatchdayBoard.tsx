"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { FixtureWithPrediction, HubSummary } from "@/lib/queries";
import { TeamLogo } from "@/components/TeamLogo";
import { getOneLineSuggestion } from "@/lib/suggestion";
import {
  formatISTDateKey,
  formatISTDayHeading,
  formatISTShortDate,
  formatISTTime,
} from "@/lib/time";

function CompBadge({ competition }: { competition: string }) {
  const lower = competition.toLowerCase();
  const isLaLiga = lower.includes("la liga") || lower.includes("laliga");
  const isUCL = lower.includes("ucl") || lower.includes("champions");
  const cls = isLaLiga
    ? "comp-badge comp-badge-laliga"
    : isUCL
    ? "comp-badge comp-badge-ucl"
    : "comp-badge comp-badge-default";
  return <span className={cls}>{isUCL ? "UCL" : competition || "—"}</span>;
}

function StrengthBadge({ confidence }: { confidence: number | null }) {
  if (confidence === null) return null;
  const pct = Math.round(confidence * 100);
  const tier =
    pct >= 58
      ? { label: "STRONG", cls: "bg-forest text-leaf2 border-forest2" }
      : pct >= 45
      ? { label: "LEAN", cls: "bg-amber-50 text-flame border-amber-200" }
      : { label: "TOSS-UP", cls: "bg-red-50 text-danger2 border-red-200" };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-bold border ${tier.cls}`}
    >
      {tier.label} {pct}%
    </span>
  );
}

function pickLabel(f: FixtureWithPrediction): string {
  if (f.predicted_outcome === "home_win") return `${f.home_short || f.home_team_name} Win`;
  if (f.predicted_outcome === "away_win") return `${f.away_short || f.away_team_name} Win`;
  return "Draw";
}

const COMP_FILTERS = ["All", "La Liga", "UCL"] as const;
type CompFilter = (typeof COMP_FILTERS)[number];
const DATE_PRESETS = [
  { id: "all", label: "All Dates" },
  { id: "today", label: "Today" },
  { id: "tomorrow", label: "Tomorrow" },
  { id: "week", label: "Next 7 Days" },
] as const;
type DatePreset = (typeof DATE_PRESETS)[number]["id"];
type OutcomeFilter = "all" | "home_win" | "draw" | "away_win";
type SortBy = "kickoff" | "confidence";

export function MatchdayBoard({
  initialFixtures,
  summary,
}: {
  initialFixtures: FixtureWithPrediction[];
  summary: HubSummary;
}) {
  const [fixtures, setFixtures] = useState<FixtureWithPrediction[]>(initialFixtures);
  const [loadingAll, setLoadingAll] = useState(false);
  const [loadedAll, setLoadedAll] = useState(initialFixtures.length >= summary.scheduled_count);
  const [compFilter, setCompFilter] = useState<CompFilter>("All");
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [customDate, setCustomDate] = useState<string>("");
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("kickoff");

  async function handleLoadAll() {
    setLoadingAll(true);
    try {
      const res = await fetch("/api/fixtures?limit=600");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.matches)) {
          setFixtures(data.matches);
          setLoadedAll(true);
        }
      }
    } finally {
      setLoadingAll(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = new Date();
    const todayKey = formatISTDateKey(now);
    const tomorrowKey = formatISTDateKey(new Date(now.getTime() + 86400000));
    const weekEndMs = now.getTime() + 7 * 86400000;

    let list = fixtures.filter((f) => {
      if (compFilter !== "All") {
        const c = f.competition.toLowerCase();
        if (compFilter === "La Liga" && !c.includes("la liga") && !c.includes("laliga")) return false;
        if (compFilter === "UCL" && !c.includes("ucl") && !c.includes("champions")) return false;
      }
      if (customDate) {
        if (formatISTDateKey(f.match_date) !== customDate) return false;
      } else if (datePreset === "today") {
        if (formatISTDateKey(f.match_date) !== todayKey) return false;
      } else if (datePreset === "tomorrow") {
        if (formatISTDateKey(f.match_date) !== tomorrowKey) return false;
      } else if (datePreset === "week") {
        const ms = new Date(f.match_date).getTime();
        if (ms > weekEndMs) return false;
      }
      if (q) {
        const hay = `${f.home_team_name} ${f.away_team_name} ${f.venue ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (outcomeFilter !== "all" && f.predicted_outcome !== outcomeFilter) {
        return false;
      }
      return true;
    });

    if (sortBy === "confidence") {
      list = [...list].sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0));
    }
    return list;
  }, [fixtures, compFilter, datePreset, customDate, outcomeFilter, search, sortBy]);

  const groupedByDate = useMemo(() => {
    if (sortBy !== "kickoff") {
      return [{ label: "Sorted by Prediction Confidence", items: filtered }];
    }
    const groups: { label: string; items: FixtureWithPrediction[] }[] = [];
    const index = new Map<string, FixtureWithPrediction[]>();
    for (const f of filtered) {
      const label = formatISTDayHeading(f.match_date);
      if (!index.has(label)) {
        const arr: FixtureWithPrediction[] = [];
        index.set(label, arr);
        groups.push({ label, items: arr });
      }
      index.get(label)!.push(f);
    }
    return groups;
  }, [filtered, sortBy]);

  const topPredictions = useMemo(() => {
    const horizon = Date.now() + 7 * 86400000;
    const near = fixtures.filter(
      (f) => f.confidence !== null && new Date(f.match_date).getTime() <= horizon
    );
    const pool = near.length >= 3 ? near : fixtures.filter((f) => f.confidence !== null);
    return [...pool]
      .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))
      .slice(0, 3);
  }, [fixtures]);

  return (
    <div className="space-y-6">
      {/* Page Header & KPI Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-leaf2 font-semibold mb-1">
            La Liga & UEFA Champions League
          </p>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-chalk">
            Matchday Predictions<span className="text-ember">.</span>
          </h1>
          <p className="text-sm text-stale mt-1">
            Data-backed match outcome forecasts, projected scorelines, and the exact stats behind every call.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 shrink-0">
          <div className="dash-card px-4 py-3">
            <p className="text-[11px] font-mono uppercase text-stale">Upcoming</p>
            <p className="text-xl font-black text-chalk">{summary.scheduled_count}</p>
          </div>
          <div className="dash-card px-4 py-3">
            <p className="text-[11px] font-mono uppercase text-stale">Accuracy</p>
            <p className="text-xl font-black text-leaf2">
              {summary.total_tracked > 0 ? `${summary.accuracy}%` : "—"}
            </p>
          </div>
          <div className="dash-card px-4 py-3 col-span-2 sm:col-span-1">
            <p className="text-[11px] font-mono uppercase text-stale">Updated</p>
            <p className="text-sm font-mono font-bold text-chalk mt-0.5">
              {summary.last_run_at ? formatISTShortDate(summary.last_run_at) : "Today"}
            </p>
          </div>
        </div>
      </div>

      {/* Strongest Calls Strip */}
      {topPredictions.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-leaf2">
              Highest-Confidence Calls (Next 7 Days)
            </h2>
            <span className="text-xs font-mono text-stale">Click any match for full reasoning</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {topPredictions.map((f) => (
              <Link
                key={`top-${f.id}`}
                href={`/matches/${f.id}`}
                prefetch={false}
                className="dash-card dash-card-hover p-4 bg-gradient-to-br from-forest/40 via-panel to-panel border-forest2/70 flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CompBadge competition={f.competition} />
                    <span className="text-[11px] font-mono text-stale">
                      {formatISTTime(f.match_date)}
                    </span>
                  </div>
                  <StrengthBadge confidence={f.confidence} />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <TeamLogo src={f.home_logo} name={f.home_team_name} shortName={f.home_short} size="sm" />
                    <span className="text-sm font-bold text-chalk truncate">{f.home_team_name}</span>
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <TeamLogo src={f.away_logo} name={f.away_team_name} shortName={f.away_short} size="sm" />
                    <span className="text-sm font-bold text-chalk truncate">{f.away_team_name}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-ghostline text-xs font-mono gap-2">
                  <span className="font-bold text-leaf2 truncate">Call: {pickLabel(f)}</span>
                  {f.most_likely_score && (
                    <span className="text-stale shrink-0">
                      Score {f.most_likely_score[0]}–{f.most_likely_score[1]}
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Filter & Search Bar */}
      <div className="dash-card p-3 sm:p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            {COMP_FILTERS.map((f) => (
              <button
                key={f}
                onClick={() => setCompFilter(f)}
                className={`filter-chip${compFilter === f ? " active" : ""}`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value as OutcomeFilter)}
              className="text-sm font-medium"
              aria-label="Filter by predicted outcome"
            >
              <option value="all">Outcome: All</option>
              <option value="home_win">Outcome: Home Win</option>
              <option value="draw">Outcome: Draw</option>
              <option value="away_win">Outcome: Away Win</option>
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search team or stadium..."
              className="text-sm w-full sm:w-48"
            />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="text-sm font-medium"
              aria-label="Sort fixtures"
            >
              <option value="kickoff">Sort: Kickoff</option>
              <option value="confidence">Sort: Confidence</option>
            </select>
          </div>
        </div>

        {/* Date-wise Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-ghostline">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-mono uppercase text-stale mr-1">Date:</span>
            {DATE_PRESETS.map((dp) => (
              <button
                key={dp.id}
                onClick={() => {
                  setDatePreset(dp.id);
                  setCustomDate("");
                }}
                className={`filter-chip${!customDate && datePreset === dp.id ? " active" : ""}`}
              >
                {dp.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={customDate}
              onChange={(e) => {
                setCustomDate(e.target.value);
                if (e.target.value && !loadedAll) {
                  handleLoadAll();
                }
              }}
              className="text-xs font-mono"
              aria-label="Filter by exact date"
            />
            {customDate && (
              <button
                onClick={() => setCustomDate("")}
                className="text-xs font-mono px-2.5 py-1.5 rounded-lg bg-ink border border-ghostline text-stale hover:text-chalk cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Results count */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-stale px-1">
        <div className="flex items-center gap-3">
          <span>
            Showing {filtered.length} of {fixtures.length} loaded ({summary.scheduled_count} total upcoming)
          </span>
          {!loadedAll && (
            <button
              onClick={handleLoadAll}
              disabled={loadingAll}
              className="px-2.5 py-1 rounded-full bg-panel border border-ghostline text-chalk font-semibold hover:border-leaf cursor-pointer disabled:opacity-50"
            >
              {loadingAll ? "Loading..." : `Load all ${summary.scheduled_count}`}
            </button>
          )}
        </div>
      </div>

      {/* Fixture Cards */}
      {filtered.length === 0 ? (
        <div className="dash-card p-12 text-center">
          <p className="text-sm font-semibold text-chalk mb-1">No matching fixtures</p>
          <p className="text-xs text-stale mb-4">
            Try clearing your filters or picking another date.
          </p>
          <button
            onClick={() => {
              setCompFilter("All");
              setDatePreset("all");
              setCustomDate("");
              setOutcomeFilter("all");
              setSearch("");
            }}
            className="filter-chip active"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {groupedByDate.map((group) => (
            <section key={group.label} className="space-y-3">
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-stale px-1">
                {group.label} · {group.items.length} match{group.items.length === 1 ? "" : "es"}
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {group.items.map((f) => {
                  const hasPred =
                    f.home_win_prob !== null &&
                    f.draw_prob !== null &&
                    f.away_win_prob !== null;
                  const hPct = hasPred ? Math.round(f.home_win_prob! * 100) : 0;
                  const dPct = hasPred ? Math.round(f.draw_prob! * 100) : 0;
                  const aPct = hasPred ? Math.round(f.away_win_prob! * 100) : 0;
                  const suggestion = getOneLineSuggestion({
                    homeTeam: f.home_short || f.home_team_name,
                    awayTeam: f.away_short || f.away_team_name,
                    homeProb: f.home_win_prob,
                    drawProb: f.draw_prob,
                    awayProb: f.away_win_prob,
                    predictedOutcome: f.predicted_outcome,
                    markets: f.markets,
                  });

                  return (
                    <Link
                      key={f.id}
                      href={`/matches/${f.id}`}
                      prefetch={false}
                      className="dash-card dash-card-hover p-4 sm:p-5 flex flex-col justify-between gap-4"
                    >
                      {/* Card Top */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CompBadge competition={f.competition} />
                          <span className="text-xs font-mono text-stale">
                            {formatISTTime(f.match_date)}
                          </span>
                        </div>
                        <StrengthBadge confidence={f.confidence} />
                      </div>

                      {/* Teams & Projected Score */}
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <TeamLogo
                              src={f.home_logo}
                              name={f.home_team_name}
                              shortName={f.home_short}
                              size="sm"
                            />
                            <p className="text-base font-bold text-chalk truncate">
                              {f.home_team_name}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <TeamLogo
                              src={f.away_logo}
                              name={f.away_team_name}
                              shortName={f.away_short}
                              size="sm"
                            />
                            <p className="text-base font-bold text-chalk truncate">
                              {f.away_team_name}
                            </p>
                          </div>
                        </div>

                        {hasPred && f.most_likely_score && (
                          <div className="text-right shrink-0">
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-ink border border-ghostline font-mono text-xs">
                              <span className="text-stale">Score</span>
                              <span className="font-bold text-chalk">
                                {f.most_likely_score[0]} – {f.most_likely_score[1]}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono text-leaf2 mt-1">
                              Why this call →
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Probability Bar & Footer */}
                      {hasPred ? (
                        <div className="space-y-2">
                          <div className="flex rounded-full overflow-hidden h-2 bg-ink">
                            <div className="prob-bar-home" style={{ width: `${hPct}%` }} />
                            <div className="prob-bar-draw" style={{ width: `${dPct}%` }} />
                            <div className="prob-bar-away" style={{ width: `${aPct}%` }} />
                          </div>
                          <div className="flex items-center justify-between text-xs font-mono">
                            <div className="flex items-center gap-3 text-stale">
                              <span>
                                <strong className="text-leaf2">Home</strong> {hPct}%
                              </span>
                              <span>
                                <strong className="text-chalk">Draw</strong> {dPct}%
                              </span>
                              <span>
                                <strong className="text-flame">Away</strong> {aPct}%
                              </span>
                            </div>
                            <span className="font-semibold text-chalk truncate max-w-[140px]">
                              {pickLabel(f)}
                            </span>
                          </div>
                          {suggestion && (
                            <div className="pt-2 border-t border-ghostline flex items-center gap-2 text-xs">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border shrink-0 ${suggestion.tagClass}`}
                              >
                                {suggestion.tag}
                              </span>
                              <span className="text-chalk font-medium truncate">{suggestion.line}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs font-mono text-stale">
                          Prediction updating soon
                        </p>
                      )}
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
