import { requireAdmin } from "@/lib/auth";
import { NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";

export async function GET() {
  try {
    await requireAdmin();
    const [runs, counts, configs] = await Promise.all([
      query(
        `SELECT id, status, model_version, fixtures_processed, predictions_written,
                track_record_synced, error, started_at, finished_at
         FROM pipeline_runs
         ORDER BY started_at DESC
         LIMIT 10`
      ),
      queryOne<{
        scheduled_matches: string;
        finished_matches: string;
        predictions: string;
        player_predictions: string;
        track_record: string;
        historical_matches: string;
      }>(`
        SELECT
          (SELECT COUNT(*) FROM matches WHERE status = 'scheduled') AS scheduled_matches,
          (SELECT COUNT(*) FROM matches WHERE status = 'finished') AS finished_matches,
          (SELECT COUNT(*) FROM predictions) AS predictions,
          (SELECT COUNT(*) FROM player_predictions) AS player_predictions,
          (SELECT COUNT(*) FROM track_record) AS track_record,
          (SELECT COUNT(*) FROM historical_matches) AS historical_matches
      `),
      query<{ key: string; value: string; description: string | null }>(
        `SELECT key, value, description
         FROM system_config
         WHERE is_secret = false
         ORDER BY key ASC`
      ),
    ]);

    return NextResponse.json({
      runs,
      latestRun: runs[0] ?? null,
      counts: counts ?? null,
      configs,
    });
  } catch (e) {
    if (e instanceof Error && ["Unauthorized", "Forbidden"].includes(e.message)) return NextResponse.json({ error: e.message }, { status: e.message === "Unauthorized" ? 401 : 403 });
    console.error("GET /api/pipeline failed:", e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
