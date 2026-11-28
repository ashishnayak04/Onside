"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { FixtureWithPrediction, HubSummary } from "@/lib/queries";
import { TeamLogo } from "@/components/TeamLogo";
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
      : { label: "RISKY", cls: "bg-red-50 text-danger2 border-red-200" };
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
    { side: "1", edge: (f.home_win_prob - mktH) * 100 },
    { side: "X", edge: (f.draw_prob - mktD) * 100 },
    { side: "2", edge: (f.away_win_prob - mktA) * 100 },
  ];
  edges.sort((a, b) => b.edge - a.edge);
  return edges[0];
}

function fairOddNum(prob: number | null): number {
  if (!prob || prob <= 0) return 2.0;
  return Math.round((1 / prob) * 100) / 100;
}

function fairOdd(prob: number | null): string {
  if (!prob || prob <= 0) return "—";
  return (1 / prob).toFixed(2);
}

function pickDetails(f: FixtureWithPrediction): { label: string; prob: number | null; odd: number } {
  if (f.predicted_outcome === "home_win") {
    return {
      label: `Back ${f.home_short || f.home_team_name}`,
      prob: f.home_win_prob,
      odd: f.odds_home ?? fairOddNum(f.home_win_prob),
    };
  }
  if (f.predicted_outcome === "away_win") {
    return {
      label: `Back ${f.away_short || f.away_team_name}`,
      prob: f.away_win_prob,
      odd: f.odds_away ?? fairOddNum(f.away_win_prob),
    };
  }
  return {
    label: "Back Draw",
    prob: f.draw_prob,
    odd: f.odds_draw ?? fairOddNum(f.draw_prob),
  };
}

interface SlipItem {
  matchId: string;
  matchLabel: string;
  pickLabel: string;
  odd: number;
  prob: number;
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
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [customDate, setCustomDate] = useState<string>("");
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("kickoff");
  const [onlyEdge, setOnlyEdge] = useState(false);

  // Interactive Bet / Acca Slip
  const [slip, setSlip] = useState<SlipItem[]>([]);
  const [slipStake, setSlipStake] = useState("100");
  const [slipOpen, setSlipOpen] = useState(false);

  function toggleSlipItem(f: FixtureWithPrediction) {
    const exists = slip.some((s) => s.matchId === f.id);
    if (exists) {
      setSlip((prev) => prev.filter((s) => s.matchId !== f.id));
      return;
    }
    const details = pickDetails(f);
    setSlip((prev) => [
      ...prev,
      {
        matchId: f.id,
        matchLabel: `${f.home_short || f.home_team_name} vs ${f.away_short || f.away_team_name}`,
        pickLabel: details.label,
        odd: details.odd,
        prob: details.prob ?? 0.5,
      },
    ]);
    setSlipOpen(true);
  }

  const accaOdds = useMemo(
    () => slip.reduce((acc, s) => acc * s.odd, 1),
    [slip]
  );
  const accaProb = useMemo(
    () => slip.reduce((acc, s) => acc * s.prob, 1) * 100,
    [slip]
  );
  const potentialReturn = (parseFloat(slipStake) || 0) * accaOdds;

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
  }, [fixtures, compFilter, datePreset, customDate, outcomeFilter, search, sortBy, onlyEdge]);

  const groupedByDate = useMemo(() => {
    if (sortBy !== "kickoff") {
      return [{ label: sortBy === "confidence" ? "Sorted by Confidence" : "Sorted by Value Edge", items: filtered }];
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

  const bestPicks = useMemo(() => {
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
    <div className="space-y-6 pb-20">
      {/* Page Header & KPI Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-leaf2 font-semibold mb-1">
            La Liga & UEFA Champions League
          </p>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-chalk">
            Matchday Picks<span className="text-ember">.</span>
          </h1>
          <p className="text-sm text-stale mt-1">
            Clear match verdicts, fair odds, and value angles — built to speed up your bet research.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 shrink-0">
          <div className="dash-card px-4 py-3">
            <p className="text-[11px] font-mono uppercase text-stale">Upcoming</p>
            <p className="text-xl font-black text-chalk">{summary.scheduled_count}</p>
          </div>
          <div className="dash-card px-4 py-3">
            <p className="text-[11px] font-mono uppercase text-stale">Hit Rate</p>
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

      {/* Today's Best Picks Strip */}
      {bestPicks.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-leaf2">
              Best Picks (Next 7 Days)
            </h2>
            <span className="text-xs font-mono text-stale">Highest win probability</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {bestPicks.map((f) => {
              const details = pickDetails(f);
              const inSlip = slip.some((s) => s.matchId === f.id);
              return (
                <div
                  key={`top-${f.id}`}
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

                  <Link href={`/matches/${f.id}`} className="space-y-1.5 block">
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamLogo src={f.home_logo} name={f.home_team_name} shortName={f.home_short} size="sm" />
                      <span className="text-sm font-bold text-chalk truncate">{f.home_team_name}</span>
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamLogo src={f.away_logo} name={f.away_team_name} shortName={f.away_short} size="sm" />
                      <span className="text-sm font-bold text-chalk truncate">{f.away_team_name}</span>
                    </div>
                  </Link>

                  <div className="flex items-center justify-between pt-2 border-t border-ghostline text-xs font-mono gap-2">
                    <span className="font-bold text-leaf2 truncate">
                      {details.label} @{details.odd.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleSlipItem(f)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer shrink-0 transition-colors ${
                        inSlip
                          ? "bg-chalk text-white"
                          : "bg-forest text-leaf2 hover:bg-leaf hover:text-white"
                      }`}
                    >
                      {inSlip ? "In Slip ✓" : "+ Slip"}
                    </button>
                  </div>
                </div>
              );
            })}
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
            <button
              onClick={() => setOnlyEdge((v) => !v)}
              className={`filter-chip${onlyEdge ? " active" : ""}`}
              title="Show only matches with bookmaker odds entered and positive value edge"
            >
              +Value Only
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value as OutcomeFilter)}
              className="text-sm font-medium"
              aria-label="Filter by recommended pick"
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
              <option value="confidence">Sort: Strongest Pick</option>
              <option value="edge">Sort: Biggest Value</option>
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
                  const details = pickDetails(f);
                  const inSlip = slip.some((s) => s.matchId === f.id);

                  return (
                    <div
                      key={f.id}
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
                        <div className="flex items-center gap-1.5">
                          {bestEdge && bestEdge.edge > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-forest text-leaf2 border border-forest2">
                              +{bestEdge.edge.toFixed(1)}% {bestEdge.side}
                            </span>
                          )}
                          <StrengthBadge confidence={f.confidence} />
                        </div>
                      </div>

                      {/* Teams & Projected Score */}
                      <Link href={`/matches/${f.id}`} className="flex items-center justify-between gap-3 group">
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <TeamLogo
                              src={f.home_logo}
                              name={f.home_team_name}
                              shortName={f.home_short}
                              size="sm"
                            />
                            <p className="text-base font-bold text-chalk truncate group-hover:text-leaf2 transition-colors">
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
                            <p className="text-base font-bold text-chalk truncate group-hover:text-leaf2 transition-colors">
                              {f.away_team_name}
                            </p>
                          </div>
                        </div>

                        {hasPred && f.most_likely_score && (
                          <div className="text-right shrink-0">
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-ink border border-ghostline font-mono text-xs">
                              <span className="text-stale">Call</span>
                              <span className="font-bold text-chalk">
                                {f.most_likely_score[0]} – {f.most_likely_score[1]}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono text-stale mt-1">
                              Inspect Match →
                            </p>
                          </div>
                        )}
                      </Link>

                      {/* Probability Bar & Footer */}
                      {hasPred ? (
                        <div className="space-y-2">
                          <div className="flex rounded-full overflow-hidden h-2 bg-ink">
                            <div className="prob-bar-home" style={{ width: `${hPct}%` }} />
                            <div className="prob-bar-draw" style={{ width: `${dPct}%` }} />
                            <div className="prob-bar-away" style={{ width: `${aPct}%` }} />
                          </div>
                          <div className="flex items-center justify-between text-xs font-mono gap-2">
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
                            <button
                              type="button"
                              onClick={() => toggleSlipItem(f)}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer shrink-0 transition-colors ${
                                inSlip
                                  ? "bg-chalk text-white"
                                  : "bg-ink border border-ghostline text-chalk hover:border-leaf"
                              }`}
                            >
                              {inSlip ? `${details.label} ✓` : `+ ${details.label}`}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs font-mono text-stale">
                          Odds & verdict updating soon
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Floating Bet / Acca Slip Bar */}
      {slip.length > 0 && (
        <div className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-96 z-50">
          <div className="dash-card shadow-2xl border-2 border-chalk bg-panel overflow-hidden">
            <button
              type="button"
              onClick={() => setSlipOpen((v) => !v)}
              className="w-full px-4 py-3 bg-chalk text-white flex items-center justify-between text-xs font-mono cursor-pointer"
            >
              <span className="font-bold">
                BET SLIP ({slip.length} {slip.length === 1 ? "Single" : "Fold Acca"})
              </span>
              <span>
                @{accaOdds.toFixed(2)} · {slipOpen ? "Hide ▼" : "Open ▲"}
              </span>
            </button>

            {slipOpen && (
              <div className="p-4 space-y-3 max-h-80 overflow-y-auto">
                <div className="space-y-2">
                  {slip.map((s) => (
                    <div
                      key={s.matchId}
                      className="flex items-center justify-between gap-2 text-xs p-2 rounded-lg bg-ink border border-ghostline"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-chalk truncate">{s.matchLabel}</p>
                        <p className="font-mono text-leaf2 font-bold">
                          {s.pickLabel} @{s.odd.toFixed(2)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSlip((prev) => prev.filter((x) => x.matchId !== s.matchId))}
                        className="text-xs font-mono text-stale hover:text-danger2 px-1.5 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-ghostline items-center">
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-stale mb-1">
                      Stake
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={slipStake}
                      onChange={(e) => setSlipStake(e.target.value)}
                      className="w-full text-sm font-mono"
                    />
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-mono uppercase text-stale">
                      Combined @{accaOdds.toFixed(2)} ({accaProb.toFixed(1)}% hit)
                    </p>
                    <p className="text-lg font-black font-mono text-leaf2">
                      Return {potentialReturn.toFixed(0)}
                    </p>
                  </div>
                </div>

                <div className="flex justify-between items-center pt-1">
                  <button
                    type="button"
                    onClick={() => setSlip([])}
                    className="text-xs font-mono text-stale hover:text-danger2 cursor-pointer"
                  >
                    Clear Slip
                  </button>
                  <Link
                    href={`/matches/${slip[0].matchId}`}
                    className="text-xs font-semibold text-leaf2 hover:underline"
                  >
                    Open First Match →
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
