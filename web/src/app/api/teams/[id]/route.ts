import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;

    const [team, recent, upcoming, rlRow] = await Promise.all([
      queryOne<{ id: string; name: string; short_name: string | null; country: string | null; logo_url: string | null }>(
        "SELECT id, name, short_name, country, logo_url FROM teams WHERE id = $1",
        [id]
      ),
      query<Record<string, unknown>>(`
        SELECT m.id, m.competition, m.match_date, m.home_score, m.away_score,
               m.home_team_id, m.away_team_id,
               ht.name AS home_team_name, at.name AS away_team_name
        FROM matches m
        JOIN teams ht ON m.home_team_id = ht.id
        JOIN teams at ON m.away_team_id = at.id
        WHERE m.status = 'finished'
          AND (m.home_team_id = $1 OR m.away_team_id = $1)
        ORDER BY m.match_date DESC
        LIMIT 8
      `, [id]),
      query<Record<string, unknown>>(`
        SELECT m.id, m.competition, m.match_date,
               ht.name AS home_team_name, at.name AS away_team_name,
               p.predicted_outcome, p.confidence
        FROM matches m
        JOIN teams ht ON m.home_team_id = ht.id
        JOIN teams at ON m.away_team_id = at.id
        LEFT JOIN LATERAL (
          SELECT predicted_outcome, confidence
          FROM predictions WHERE match_id = m.id ORDER BY created_at DESC LIMIT 1
        ) p ON TRUE
        WHERE m.status = 'scheduled'
          AND m.match_date >= NOW() - INTERVAL '3 hours'
          AND (m.home_team_id = $1 OR m.away_team_id = $1)
        ORDER BY m.match_date ASC
        LIMIT 5
      `, [id]),
      queryOne<{ value: string }>(
        "SELECT value FROM system_config WHERE key = 'model_team_residuals'"
      ),
    ]);

    if (!team) {
      return NextResponse.json({ error: "Team not found" }, { status: 404 });
    }

    let rl: { att: number; def: number; reward: number; n: number } | null = null;
    if (rlRow?.value) {
      try {
        const parsed = JSON.parse(rlRow.value) as Record<string, { att: number; def: number; reward: number; n: number }>;
        rl = parsed[team.name] ?? null;
      } catch {
        rl = null;
      }
    }

    return NextResponse.json({ team, recent, upcoming, rl });
  } catch (e) {
    console.error("GET /api/teams/[id] failed:", e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
