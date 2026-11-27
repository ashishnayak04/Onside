"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { FixtureWithPrediction, HubSummary } from "@/lib/queries";
import { TeamLogo } from "@/components/TeamLogo";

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

function ConfidenceBadge({ confidence }: { confidence: number | null }) {
  if (confidence === null) return null;
  const pct = Math.round(confidence * 100);
  const tier =
    pct >= 55
      ? { label: "HIGH", cls: "bg-forest text-leaf2 border-forest2" }
      : pct >= 42
      ? { label: "MED", cls: "bg-amber-50 text-flame border-amber-200" }
      : { label: "LOW", cls: "bg-red-50 text-danger2 border-red-200" };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-bold border ${tier.cls}`}
    >
      {tier.label} {pct}%
    </span>
  );
}

function computeBestEdge(f: FixtureWithPrediction): { side: string; edge: number } | null {
  if (
    f.odds_home == null ||
    f.odds_draw == null ||
    f.odds_away == null ||
    f.home_win_prob == null ||
    f.draw_prob == null ||
    f.away_win_prob == null
  ) {
    return null;
  }
  const invSum = 1 / f.odds_home + 1 / f.odds_draw + 1 / f.odds_away;
  if (invSum <= 0) return null;
  const mktH = 1 / f.odds_home / invSum;
  const mktD = 1 / f.odds_draw / invSum;
  const mktA = 1 / f.odds_away / invSum;
  const edges = [
    { side: "H", edge: (f.home_win_prob - mktH) * 100 },
    { side: "D", edge: (f.draw_prob - mktD) * 100 },
    { side: "A", edge: (f.away_win_prob - mktA) * 100 },
  ];
  edges.sort((a, b) => b.edge - a.edge);
  return edges[0];
}

function formatDayHeading(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((startOfTarget.getTime() - startOfToday.getTime()) / 86400000);
  const formatted = d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  if (diffDays === 0) return `Today · ${formatted}`;
  if (diffDays === 1) return `Tomorrow · ${formatted}`;
  return formatted;
}

function formatKickoffTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fairOdd(prob: number | null): string {
  if (!prob || prob <= 0) return "—";
  return (1 / prob).toFixed(2);
}

const COMP_FILTERS = ["All", "La Liga", "UCL"] as const;
type CompFilter = (typeof COMP_FILTERS)[number];
type OutcomeFilter = "all" | "home_win" | "draw" | "away_win";
type SortBy = "kickoff" | "confidence" | "edge";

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
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("kickoff");
  const [onlyEdge, setOnlyEdge] = useState(false);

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
    let list = fixtures.filter((f) => {
      if (compFilter !== "All") {
        const c = f.competition.toLowerCase();
        if (compFilter === "La Liga" && !c.includes("la liga") && !c.includes("laliga")) return false;
        if (compFilter === "UCL" && !c.includes("ucl") && !c.includes("champions")) return false;
      }
      if (q) {
        const hay = `${f.home_team_name} ${f.away_team_name} ${f.venue ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (onlyEdge) {
        const best = computeBestEdge(f);
        if (!best || best.edge <= 0) return false;
      }
      if (outcomeFilter !== "all" && f.predicted_outcome !== outcomeFilter) {
        return false;
      }
      return true;
    });

    if (sortBy === "confidence") {
      list = [...list].sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0));
    } else if (sortBy === "edge") {
      list = [...list].sort((a, b) => {
        const ea = computeBestEdge(a)?.edge ?? -999;
        const eb = computeBestEdge(b)?.edge ?? -999;
        return eb - ea;
      });
    }
    return list;
  }, [fixtures, compFilter, outcomeFilter, search, sortBy, onlyEdge]);

  const groupedByDate = useMemo(() => {
    if (sortBy !== "kickoff") {
      return [{ label: sortBy === "confidence" ? "Sorted by Confidence" : "Sorted by Market Edge", items: filtered }];
    }
    const groups: { label: string; items: FixtureWithPrediction[] }[] = [];
    const index = new Map<string, FixtureWithPrediction[]>();
    for (const f of filtered) {
      const label = formatDayHeading(f.match_date);
      if (!index.has(label)) {
        const arr: FixtureWithPrediction[] = [];
        index.set(label, arr);
        groups.push({ label, items: arr });
      }
      index.get(label)!.push(f);
    }
    return groups;
  }, [filtered, sortBy]);

  return (
    <div className="space-y-6">
      {/* Page Header & KPI Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-leaf2 font-semibold mb-1">
            La Liga & UEFA Champions League
          </p>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-chalk">
            Matchday Hub<span className="text-ember">.</span>
          </h1>
          <p className="text-sm text-stale mt-1">
            Pre-match probabilities, expected goals, and transparent drivers for every scheduled fixture.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 shrink-0">
          <div className="dash-card px-4 py-3">
            <p className="text-[11px] font-mono uppercase text-stale">Scheduled</p>
            <p className="text-xl font-black text-chalk">{summary.scheduled_count}</p>
          </div>
          <div className="dash-card px-4 py-3">
            <p className="text-[11px] font-mono uppercase text-stale">Track Record</p>
            <p className="text-xl font-black text-leaf2">
              {summary.total_tracked > 0 ? `${summary.accuracy}%` : "—"}
            </p>
          </div>
          <div className="dash-card px-4 py-3 col-span-2 sm:col-span-1">
            <p className="text-[11px] font-mono uppercase text-stale">Last Sync</p>
            <p className="text-sm font-mono font-bold text-chalk mt-0.5">
              {summary.last_run_at
                ? new Date(summary.last_run_at).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                  })
                : "Manual"}
            </p>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="dash-card p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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
          <button
            onClick={() => setOnlyEdge((v) => !v)}
            className={`filter-chip${onlyEdge ? " active" : ""}`}
            title="Show only matches with bookmaker odds entered and positive model edge"
          >
            +Edge Only
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <select
            value={outcomeFilter}
            onChange={(e) => setOutcomeFilter(e.target.value as OutcomeFilter)}
            className="text-sm font-medium"
            aria-label="Filter by predicted outcome"
          >
            <option value="all">Pick: All Outcomes</option>
            <option value="home_win">Pick: Home Win</option>
            <option value="draw">Pick: Draw</option>
            <option value="away_win">Pick: Away Win</option>
          </select>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search team or venue..."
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
            <option value="edge">Sort: Market Edge</option>
          </select>
        </div>
      </div>

      {/* Results count */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-stale px-1">
        <div className="flex items-center gap-3">
          <span>
            Showing {filtered.length} of {fixtures.length} loaded ({summary.scheduled_count} total scheduled)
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
        {summary.model_version && <span>Model: {summary.model_version}</span>}
      </div>

      {/* Fixture Cards */}
      {filtered.length === 0 ? (
        <div className="dash-card p-12 text-center">
          <p className="text-sm font-semibold text-chalk mb-1">No matching fixtures</p>
          <p className="text-xs text-stale mb-4">
            Try clearing your search or switching competition filters.
          </p>
          <button
            onClick={() => {
              setCompFilter("All");
              setSearch("");
              setOnlyEdge(false);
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
                  const bestEdge = computeBestEdge(f);
                  const pickLabel =
                    f.predicted_outcome === "home_win"
                      ? `${f.home_short || f.home_team_name} Win`
                      : f.predicted_outcome === "away_win"
                      ? `${f.away_short || f.away_team_name} Win`
                      : f.predicted_outcome === "draw"
                      ? "Draw"
                      : null;

                  return (
                    <Link
                      key={f.id}
                      href={`/matches/${f.id}`}
                      className="dash-card dash-card-hover p-4 sm:p-5 flex flex-col justify-between gap-4"
                    >
                      {/* Card Top */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CompBadge competition={f.competition} />
                          <span className="text-xs font-mono text-stale">
                            {formatKickoffTime(f.match_date)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {bestEdge && bestEdge.edge > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-forest text-leaf2 border border-forest2">
                              +{bestEdge.edge.toFixed(1)}% {bestEdge.side}
                            </span>
                          )}
                          <ConfidenceBadge confidence={f.confidence} />
                        </div>
                      </div>

                      {/* Teams & Expected Score */}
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

                        {hasPred && (
                          <div className="text-right shrink-0">
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-ink border border-ghostline font-mono text-xs">
                              <span className="text-stale">xG</span>
                              <span className="font-bold text-chalk">
                                {f.predicted_home_score?.toFixed(2)} – {f.predicted_away_score?.toFixed(2)}
                              </span>
                            </div>
                            {f.most_likely_score && (
                              <p className="text-[11px] font-mono text-stale mt-1">
                                Top score: <strong className="text-chalk">{f.most_likely_score[0]}–{f.most_likely_score[1]}</strong>
                              </p>
                            )}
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
                                <strong className="text-leaf2">1</strong> {hPct}%{" "}
                                <span className="opacity-70">@{fairOdd(f.home_win_prob)}</span>
                              </span>
                              <span>
                                <strong className="text-chalk">X</strong> {dPct}%{" "}
                                <span className="opacity-70">@{fairOdd(f.draw_prob)}</span>
                              </span>
                              <span>
                                <strong className="text-flame">2</strong> {aPct}%{" "}
                                <span className="opacity-70">@{fairOdd(f.away_win_prob)}</span>
                              </span>
                            </div>
                            {pickLabel && (
                              <span className="font-semibold text-chalk truncate max-w-[140px]">
                                Pick: {pickLabel}
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs font-mono text-stale">
                          Prediction pending next pipeline run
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
