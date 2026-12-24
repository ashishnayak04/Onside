import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PipelineTriggerButton } from "@/components/PipelineTriggerButton";
import { query, queryOne } from "@/lib/db";
import { getHubSummary, getRLStats } from "@/lib/queries";
import { formatISTDateTime } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function PipelineStatusPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "super_admin") redirect("/");
  const [summary, rlStats, runs, counts, configs] = await Promise.all([
    getHubSummary(),
    getRLStats(),
    query<Record<string, unknown>>(`
      SELECT id, status, model_version, fixtures_processed, predictions_written,
             track_record_synced, error, started_at, finished_at
      FROM pipeline_runs
      ORDER BY started_at DESC
      LIMIT 10
    `).catch(() => []),
    queryOne<Record<string, string>>(`
      SELECT
        (SELECT COUNT(*) FROM matches WHERE status = 'scheduled') AS scheduled_matches,
        (SELECT COUNT(*) FROM matches WHERE status = 'finished') AS finished_matches,
        (SELECT COUNT(*) FROM predictions) AS predictions,
        (SELECT COUNT(*) FROM player_predictions) AS player_predictions,
        (SELECT COUNT(*) FROM track_record) AS track_record,
        (SELECT COUNT(*) FROM historical_matches) AS historical_matches
    `).catch(() => null),
    query<{ key: string; value: string; description: string | null }>(`
      SELECT key, value, description
      FROM system_config
      WHERE is_secret = false
        AND key NOT IN ('model_team_residuals', 'model_rl_stats')
      ORDER BY key ASC
    `).catch(() => []),
  ]);

  return (
    <AppShell summary={summary}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-leaf2 font-semibold mb-1">
              Batch Model Operations
            </p>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-chalk">
              Pipeline Status<span className="text-ember">.</span>
            </h1>
            <p className="text-sm text-stale mt-1">
              Health of the Python ingestion, feature engineering, calibration, and RL feedback jobs.
            </p>
          </div>
          {process.env.ENABLE_LOCAL_PIPELINE === "true" ? <PipelineTriggerButton /> : <span className="text-sm text-stale">Runs are scheduled by the hosting worker.</span>}
        </div>

        {rlStats && (
          <div className="dash-card p-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <p className="text-[11px] font-mono uppercase text-stale">RL Total Reward</p>
              <p className={`text-2xl font-black font-mono mt-0.5 ${rlStats.total_reward >= 0 ? "text-leaf2" : "text-danger2"}`}>
                {rlStats.total_reward >= 0 ? `+${rlStats.total_reward.toFixed(2)}` : rlStats.total_reward.toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-mono uppercase text-stale">Avg Brier Score</p>
              <p className="text-2xl font-black font-mono text-chalk mt-0.5">{rlStats.avg_brier.toFixed(4)}</p>
            </div>
            <div>
              <p className="text-[11px] font-mono uppercase text-stale">Scored Matches</p>
              <p className="text-2xl font-black font-mono text-chalk mt-0.5">{rlStats.matches_scored}</p>
            </div>
            <div>
              <p className="text-[11px] font-mono uppercase text-stale">Teams Adjusted</p>
              <p className="text-2xl font-black font-mono text-chalk mt-0.5">{rlStats.teams_adjusted}</p>
            </div>
          </div>
        )}

        {counts && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: "Scheduled", val: counts.scheduled_matches },
              { label: "Finished", val: counts.finished_matches },
              { label: "Historical", val: counts.historical_matches },
              { label: "Predictions", val: counts.predictions },
              { label: "Player Props", val: counts.player_predictions },
              { label: "Track Record", val: counts.track_record },
            ].map((c) => (
              <div key={c.label} className="dash-card p-4">
                <p className="text-[11px] font-mono uppercase text-stale">{c.label}</p>
                <p className="text-2xl font-black font-mono text-chalk mt-1">{c.val}</p>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 dash-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-ghostline">
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-stale">
                Recent Pipeline Runs
              </h2>
            </div>
            {runs.length === 0 ? (
              <div className="p-8 text-center text-sm text-stale">No pipeline runs recorded yet.</div>
            ) : (
              <div className="table-scroll">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-ink border-b border-ghostline text-left text-xs font-mono uppercase text-stale">
                      <th className="px-4 py-3">Started</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Fixtures</th>
                      <th className="px-4 py-3">Preds</th>
                      <th className="px-4 py-3">Model</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((r, i) => (
                      <tr key={String(r.id)} className={i % 2 === 0 ? "bg-panel" : "bg-ink/40"}>
                        <td className="px-4 py-3 font-mono text-xs text-chalk">
                          {r.started_at ? formatISTDateTime(String(r.started_at)) : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-xs font-mono font-bold ${
                              r.status === "success"
                                ? "bg-forest text-leaf2"
                                : r.status === "running"
                                ? "bg-amber-50 text-flame"
                                : "bg-red-50 text-danger2"
                            }`}
                          >
                            {String(r.status ?? "unknown")}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">{String(r.fixtures_processed ?? "—")}</td>
                        <td className="px-4 py-3 font-mono text-xs">{String(r.predictions_written ?? "—")}</td>
                        <td className="px-4 py-3 font-mono text-xs text-stale">
                          {String(r.model_version ?? "—")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="dash-card p-5 space-y-3">
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-stale">
                Model Calibration Parameters
              </h2>
              {configs.length === 0 ? (
                <p className="text-xs text-stale">No non-secret config entries.</p>
              ) : (
                <div className="divide-y divide-ghostline">
                  {configs.map((c) => (
                    <div key={c.key} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-stale">{c.key}</span>
                      <span className="font-mono font-bold text-chalk">{c.value}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="dash-card p-5 space-y-2">
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-stale">
                Run Locally
              </h2>
              <p className="text-xs text-stale">
                Refresh fixtures and regenerate predictions from PowerShell:
              </p>
              <pre className="p-3 rounded-lg bg-ink border border-ghostline text-xs font-mono text-chalk overflow-x-auto">
                .\run.ps1 pipeline -SkipHistorical
              </pre>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
