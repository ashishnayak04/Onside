"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TeamLogo } from "@/components/TeamLogo";
import { formatISTShortDate } from "@/lib/time";

interface TeamProfileResponse {
  team: {
    id: string;
    name: string;
    short_name: string | null;
    country: string | null;
    logo_url: string | null;
  };
  recent: {
    id: string;
    competition: string;
    match_date: string;
    home_score: number | null;
    away_score: number | null;
    home_team_id: string;
    away_team_id: string;
    home_team_name: string;
    away_team_name: string;
  }[];
  upcoming: {
    id: string;
    competition: string;
    match_date: string;
    home_team_name: string;
    away_team_name: string;
    predicted_outcome: string | null;
    confidence: number | null;
  }[];
  rl: { att: number; def: number; reward: number; n: number } | null;
}

export function TeamDrawer({
  teamId,
  onClose,
}: {
  teamId: string | null;
  onClose: () => void;
}) {
  const [data, setData] = useState<TeamProfileResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!teamId) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/teams/${teamId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [teamId]);

  if (!teamId) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs" onClick={onClose}>
      <div
        className="w-full max-w-md bg-panel h-full overflow-y-auto shadow-2xl border-l border-ghostline p-5 sm:p-6 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-ghostline pb-4">
          {loading || !data ? (
            <span className="text-sm font-mono text-stale">Loading team profile...</span>
          ) : (
            <div className="flex items-center gap-3 min-w-0">
              <TeamLogo
                src={data.team.logo_url}
                name={data.team.name}
                shortName={data.team.short_name}
                size="md"
              />
              <div className="min-w-0">
                <h2 className="text-lg font-black text-chalk truncate">{data.team.name}</h2>
                <p className="text-xs font-mono text-stale">{data.team.country ?? "Club"}</p>
              </div>
            </div>
          )}
          <button
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg bg-ink border border-ghostline text-xs font-mono font-bold text-chalk cursor-pointer"
          >
            ✕
          </button>
        </div>

        {data && (
          <>
            {data.rl && (
              <div className="rounded-xl p-4 bg-ink border border-ghostline grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="text-[10px] font-mono uppercase text-stale">RL Attack</p>
                  <p className="text-base font-black font-mono text-chalk">{data.rl.att.toFixed(2)}×</p>
                </div>
                <div>
                  <p className="text-[10px] font-mono uppercase text-stale">RL Defense</p>
                  <p className="text-base font-black font-mono text-chalk">{data.rl.def.toFixed(2)}×</p>
                </div>
                <div>
                  <p className="text-[10px] font-mono uppercase text-stale">RL Reward</p>
                  <p className={`text-base font-black font-mono ${data.rl.reward >= 0 ? "text-leaf2" : "text-danger2"}`}>
                    {data.rl.reward >= 0 ? `+${data.rl.reward.toFixed(2)}` : data.rl.reward.toFixed(2)}
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-stale">
                Recent Results ({data.recent.length})
              </h3>
              {data.recent.length === 0 ? (
                <p className="text-xs text-stale">No finished matches in DB.</p>
              ) : (
                <div className="space-y-2">
                  {data.recent.map((m) => {
                    const isHome = m.home_team_id === data.team.id;
                    const gf = isHome ? m.home_score : m.away_score;
                    const ga = isHome ? m.away_score : m.home_score;
                    const res =
                      gf !== null && ga !== null
                        ? gf > ga
                          ? { label: "W", cls: "bg-forest text-leaf2" }
                          : gf === ga
                          ? { label: "D", cls: "bg-ink text-stale" }
                          : { label: "L", cls: "bg-red-50 text-danger2" }
                        : { label: "—", cls: "bg-ink text-stale" };
                    return (
                      <Link
                        key={m.id}
                        href={`/matches/${m.id}`}
                        onClick={onClose}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-ink/60 border border-ghostline hover:border-leaf text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-chalk truncate">
                            {m.home_team_name} vs {m.away_team_name}
                          </p>
                          <p className="font-mono text-[11px] text-stale">
                            {formatISTShortDate(m.match_date)} · {m.competition}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-chalk">
                            {m.home_score ?? "-"}–{m.away_score ?? "-"}
                          </span>
                          <span className={`px-2 py-0.5 rounded font-mono font-bold ${res.cls}`}>
                            {res.label}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-stale">
                Upcoming Schedule ({data.upcoming.length})
              </h3>
              {data.upcoming.length === 0 ? (
                <p className="text-xs text-stale">No upcoming scheduled fixtures.</p>
              ) : (
                <div className="space-y-2">
                  {data.upcoming.map((m) => (
                    <Link
                      key={m.id}
                      href={`/matches/${m.id}`}
                      onClick={onClose}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-ink/60 border border-ghostline hover:border-leaf text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-chalk truncate">
                          {m.home_team_name} vs {m.away_team_name}
                        </p>
                        <p className="font-mono text-[11px] text-stale">
                          {new Date(m.match_date).toLocaleDateString("en-GB", {
                            day: "numeric",
                            month: "short",
                          })}{" "}
                          · {m.competition}
                        </p>
                      </div>
                      {m.confidence !== null && (
                        <span className="font-mono font-bold text-leaf2 shrink-0">
                          {Math.round(m.confidence * 100)}%
                        </span>
                      )}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
