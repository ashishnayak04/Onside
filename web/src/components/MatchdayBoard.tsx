"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { FixtureWithPrediction, HubSummary } from "@/lib/queries";
import { TeamLogo } from "@/components/TeamLogo";
import { getOneLineSuggestion } from "@/lib/suggestion";
import { COMP_THEMES, getCompThemeId } from "@/lib/theme";
import {
  formatISTDateKey,
  formatISTDayHeading,
  formatISTShortDate,
  formatISTTime,
} from "@/lib/time";

function CompBadge({ competition }: { competition: string }) {
  const theme = getCompThemeId(competition);
  const cls =
    theme === "laliga"
      ? "comp-badge comp-badge-laliga"
      : theme === "ucl"
      ? "comp-badge comp-badge-ucl"
      : theme === "epl"
      ? "comp-badge comp-badge-epl"
      : "comp-badge comp-badge-default";
  const label = theme === "ucl" ? "UCL" : theme === "epl" ? "Premier League" : competition || "—";
  return <span className={cls}>{label}</span>;
}

function StrengthBadge({ confidence }: { confidence: number | null }) {
  if (confidence === null) return null;
  const pct = Math.round(confidence * 100);
  const tier =
    pct >= 60
      ? { label: "HIGH", cls: "bg-forest text-leaf2 border-forest2" }
      : pct >= 48
      ? { label: "LEAN", cls: "bg-amber-50 text-flame border-amber-200" }
      : { label: "LOW", cls: "bg-red-50 text-danger2 border-red-200" };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-bold border tabular-nums ${tier.cls}`}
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

const COMP_TABS = [
  { id: "All", label: "All Leagues", theme: COMP_THEMES.default },
  { id: "La Liga", label: "La Liga", theme: COMP_THEMES.laliga },
  { id: "UCL", label: "Champions League", theme: COMP_THEMES.ucl },
  { id: "Premier League", label: "Premier League", theme: COMP_THEMES.epl },
] as const;

type CompFilter = (typeof COMP_TABS)[number]["id"];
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
  recentResults = [],
  summary,
}: {
  initialFixtures: FixtureWithPrediction[];
  recentResults?: FixtureWithPrediction[];
  summary: HubSummary;
}) {
  const [fixtures, setFixtures] = useState<FixtureWithPrediction[]>(initialFixtures);
  const [viewMode, setViewMode] = useState<"upcoming" | "results">("upcoming");
  const [loadError, setLoadError] = useState("");
  const [loadingAll, setLoadingAll] = useState(false);
  const [loadedAll, setLoadedAll] = useState(initialFixtures.length >= summary.scheduled_count);
  const [compFilter, setCompFilter] = useState<CompFilter>("All");
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [customDate, setCustomDate] = useState<string>("");
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("kickoff");

  const activeTheme = COMP_THEMES[getCompThemeId(compFilter)];

  async function handleLoadAll() {
    setLoadingAll(true);
    setLoadError("");
    try {
      const res = await fetch("/api/fixtures?limit=600", { cache: "no-store" });
      if (!res.ok) throw new Error("Fixtures unavailable");
      const data = await res.json();
      if (!Array.isArray(data.matches)) throw new Error("Invalid fixture response");
      setFixtures(data.matches);
      setLoadedAll(true);
      if (data.matches.length < summary.scheduled_count) setLoadError("Showing the first 600 fixtures; remaining fixtures are not loaded.");
    } catch {
      setLoadError("Could not load all fixtures. Try again or refresh this page.");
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
    const sourceList = viewMode === "results" ? recentResults : fixtures;

    let list = sourceList.filter((f) => {
      if (compFilter !== "All") {
        const t = getCompThemeId(f.competition);
        if (compFilter === "La Liga" && t !== "laliga") return false;
        if (compFilter === "UCL" && t !== "ucl") return false;
        if (compFilter === "Premier League" && t !== "epl") return false;
      }
      if (viewMode === "upcoming") {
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
  }, [fixtures, recentResults, viewMode, compFilter, datePreset, customDate, outcomeFilter, search, sortBy]);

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
    const scoped = fixtures.filter((f) => {
      if (compFilter === "All") return true;
      return getCompThemeId(f.competition) === getCompThemeId(compFilter);
    });
    const near = scoped.filter(
      (f) => f.confidence !== null && new Date(f.match_date).getTime() <= horizon
    );
    const pool = near;
    return [...pool]
      .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))
      .slice(0, 3);
  }, [fixtures, compFilter]);

  return (
    <div className="space-y-6">
      <div className="dash-card p-3 text-sm text-stale" role="status">
        {summary.last_live_attempt_status === "success" && summary.last_live_sync_at && Date.now() - Date.parse(summary.last_live_sync_at) <= 3 * 3600000
          ? "Last complete provider refresh succeeded. Free-tier scores and schedules may be delayed."
          : "Fixture data may be stale or unverified. Check official fixtures and results before relying on these dates."}
        {" "}Last refresh attempt: {summary.last_live_attempt_status || "Not verified"}. Source: {summary.last_live_source || "Not verified"}. Predictions are estimates, not guarantees.
        {" "}<button className="underline" onClick={() => window.location.reload()}>Refresh</button>
      </div>
      {loadError && <p role="alert" className="text-danger2">{loadError}</p>}
      {/* Dynamic Competition-Themed Broadcast Hero */}
      <div className={`rounded-2xl p-6 sm:p-8 shadow-lg transition-all duration-300 ${activeTheme.heroClass}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-bold uppercase tracking-wider ${activeTheme.badgeClass}`}>
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: activeTheme.dotColor }} />
              {activeTheme.label}
            </span>
            <h1 className={`text-3xl sm:text-4xl font-black tracking-tight ${activeTheme.heroTextClass}`}>
              Matchday Predictions<span className={activeTheme.accentTextClass}>.</span>
            </h1>
            <p className={`text-sm max-w-xl ${activeTheme.heroSubClass}`}>
              {activeTheme.tagline} — match verdicts, probabilistic estimates, and the exact form & xG stats behind every prediction.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 shrink-0">
            <div className="rounded-xl px-4 py-3 bg-white/10 backdrop-blur border border-white/15">
              <p className="text-[10px] font-mono uppercase text-white/70">Upcoming</p>
              <p className="text-xl font-black text-white tabular-nums">{summary.scheduled_count}</p>
            </div>
            <div className="rounded-xl px-4 py-3 bg-white/10 backdrop-blur border border-white/15">
              <p className="text-[10px] font-mono uppercase text-white/70">Accuracy</p>
              <p className={`text-xl font-black tabular-nums ${activeTheme.accentTextClass}`}>
                {summary.total_tracked > 0 ? `${summary.accuracy}%` : "—"}
              </p>
            </div>
            <div className="rounded-xl px-4 py-3 bg-white/10 backdrop-blur border border-white/15">
              <p className="text-[10px] font-mono uppercase text-white/70">Data sync</p>
              <p className="text-sm font-mono font-bold text-white mt-0.5">
                {summary.last_live_sync_at ? formatISTShortDate(summary.last_live_sync_at) : "Unverified"}
              </p>
            </div>
          </div>
        </div>

        {/* Branded Competition Switcher */}
        <div className="flex items-center gap-2 flex-wrap mt-6 pt-5 border-t border-white/10">
          {COMP_TABS.map((tab) => {
            const isSelected = compFilter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setCompFilter(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  isSelected
                    ? "bg-white text-chalk shadow-sm"
                    : "bg-white/10 text-white/80 hover:bg-white/20 hover:text-white"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: tab.theme.dotColor }}
                />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Strongest Calls Strip */}
      {topPredictions.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-stale">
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
                className="dash-card dash-card-hover p-4 flex flex-col justify-between gap-3"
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

                <div className="flex items-center justify-between gap-2 py-1">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <TeamLogo src={f.home_logo} name={f.home_team_name} shortName={f.home_short} size="sm" />
                    <span className="text-sm font-bold text-chalk truncate">{f.home_short || f.home_team_name}</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-ink border border-ghostline font-mono text-xs font-black text-chalk tabular-nums shrink-0">
                    {f.most_likely_score ? `${f.most_likely_score[0]}–${f.most_likely_score[1]}` : "VS"}
                  </span>
                  <div className="flex items-center justify-end gap-2 min-w-0 flex-1">
                    <span className="text-sm font-bold text-chalk truncate">{f.away_short || f.away_team_name}</span>
                    <TeamLogo src={f.away_logo} name={f.away_team_name} shortName={f.away_short} size="sm" />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-ghostline text-xs font-mono">
                  <span className="font-bold text-leaf2 truncate">Call: {pickLabel(f)}</span>
                  <span className="text-stale">Full breakdown →</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Filter & Date Bar */}
      <div className="dash-card p-3 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setViewMode("upcoming")}
              className={`filter-chip${viewMode === "upcoming" ? " active" : ""}`}
            >
              Upcoming
            </button>
            <button
              onClick={() => { setViewMode("results"); setOutcomeFilter("all"); setSortBy("kickoff"); }}
              className={`filter-chip${viewMode === "results" ? " active" : ""}`}
            >
              Recent Results ({recentResults.length})
            </button>
            <span className="text-ghostline hidden sm:inline">|</span>
            {viewMode === "upcoming" && (
              <>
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
              </>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <select
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value as OutcomeFilter)}
              className="text-xs sm:text-sm font-medium"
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
              placeholder="Search team..." aria-label="Search teams"
              className="text-xs sm:text-sm w-full sm:w-44"
            />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="text-xs sm:text-sm font-medium"
              aria-label="Sort fixtures"
            >
              <option value="kickoff">Sort: Kickoff</option>
              <option value="confidence">Sort: Confidence</option>
            </select>
          </div>
        </div>
      </div>

      {/* Results count */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-stale px-1">
        <div className="flex items-center gap-3">
          <span>
            Showing {filtered.length} of {viewMode === "results" ? recentResults.length + " recent results" : fixtures.length + " loaded (" + summary.scheduled_count + " total upcoming)"}
          </span>
          {viewMode === "upcoming" && !loadedAll && (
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

      {/* Broadcast Split-Crest Fixture Cards */}
      {filtered.length === 0 ? (
        <div className="dash-card p-12 text-center space-y-3">
          <p className="text-base font-bold text-chalk">
            {compFilter === "Premier League"
              ? "Premier League Integration Coming Next"
              : "No matching fixtures"}
          </p>
          <p className="text-xs text-stale max-w-md mx-auto">
            {compFilter === "Premier League"
              ? "The Premier League theme is ready—once we wire PL ingestion into the pipeline, live fixtures and predictions will appear here."
              : "Try clearing your filters or picking another date."}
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
                          <span className="text-xs font-mono text-stale tabular-nums">
                            {formatISTTime(f.match_date)}
                          </span>
                        </div>
                        <StrengthBadge confidence={f.confidence} />
                      </div>

                      {/* Broadcast Split-Crest Matchup */}
                      <div className="flex items-center justify-between gap-3 py-1">
                        <div className="flex-1 flex flex-col items-center text-center gap-1.5 min-w-0">
                          <TeamLogo
                            src={f.home_logo}
                            name={f.home_team_name}
                            shortName={f.home_short}
                            size="md"
                          />
                          <p className="text-sm font-bold text-chalk leading-tight line-clamp-2">
                            {f.home_team_name}
                          </p>
                        </div>

                        <div className="flex flex-col items-center shrink-0 px-2">
                          <div className="px-3 py-1.5 rounded-xl bg-ink border border-ghostline font-mono text-sm font-black text-chalk tabular-nums">
                            {f.status === "finished" && f.home_score !== null && f.away_score !== null
                              ? `${f.home_score} – ${f.away_score}`
                              : hasPred && f.most_likely_score
                              ? `${f.most_likely_score[0]} – ${f.most_likely_score[1]}`
                              : "VS"}
                          </div>
                          <span className="text-[10px] font-mono uppercase text-stale mt-1">
                            {f.status === "finished" ? "Final" : hasPred ? "Projected" : "Kickoff"}
                          </span>
                        </div>

                        <div className="flex-1 flex flex-col items-center text-center gap-1.5 min-w-0">
                          <TeamLogo
                            src={f.away_logo}
                            name={f.away_team_name}
                            shortName={f.away_short}
                            size="md"
                          />
                          <p className="text-sm font-bold text-chalk leading-tight line-clamp-2">
                            {f.away_team_name}
                          </p>
                        </div>
                      </div>

                      {/* Probability Bar & One-Line Suggestion */}
                      {hasPred ? (
                        <div className="space-y-2">
                          <div className="flex rounded-full overflow-hidden h-2 bg-ink">
                            <div className="prob-bar-home" style={{ width: `${hPct}%` }} />
                            <div className="prob-bar-draw" style={{ width: `${dPct}%` }} />
                            <div className="prob-bar-away" style={{ width: `${aPct}%` }} />
                          </div>
                          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                            <div className="flex items-center gap-3 text-stale">
                              <span>
                                <strong className="text-leaf2">1</strong> {hPct}%
                              </span>
                              <span>
                                <strong className="text-chalk">X</strong> {dPct}%
                              </span>
                              <span>
                                <strong className="text-flame">2</strong> {aPct}%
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
                        <p className="text-xs font-mono text-stale text-center">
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
