import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const matchId = searchParams.get("match_id");

    if (matchId) {
      const predictions = await query(
        `SELECT p.*, m.home_team_id, m.away_team_id,
          ht.name as home_team_name, at.name as away_team_name,
          m.home_score, m.away_score, m.match_date, m.competition,
          m.odds_home, m.odds_draw, m.odds_away
         FROM predictions p
         JOIN matches m ON p.match_id = m.id
         LEFT JOIN teams ht ON m.home_team_id = ht.id
         LEFT JOIN teams at ON m.away_team_id = at.id
         WHERE p.match_id = $1
         ORDER BY p.created_at DESC LIMIT 1`,
        [matchId]
      );

      const playerPreds = predictions.length > 0
        ? await query(
            `SELECT pp.*, pl.name as player_name, t.name as team_name, pl.position
             FROM player_predictions pp
             JOIN players pl ON pp.player_id = pl.id
             LEFT JOIN teams t ON pl.team_id = t.id
             WHERE pp.prediction_id = $1
             ORDER BY pp.goal_prob DESC`,
            [predictions[0].id]
          )
        : [];

      return NextResponse.json({ prediction: predictions[0] || null, playerPredictions: playerPreds });
    }

    const predictions = await query(`
      SELECT DISTINCT ON (m.id)
        p.id, p.match_id, p.predicted_home_score, p.predicted_away_score,
        p.predicted_outcome, p.home_win_prob, p.draw_prob, p.away_win_prob,
        p.confidence, p.model_version, p.created_at,
        m.match_date, m.competition, m.home_score, m.away_score, m.status,
        m.odds_home, m.odds_draw, m.odds_away,
        ht.name as home_team_name, at.name as away_team_name
      FROM predictions p
      JOIN matches m ON p.match_id = m.id
      LEFT JOIN teams ht ON m.home_team_id = ht.id
      LEFT JOIN teams at ON m.away_team_id = at.id
      ORDER BY m.id, p.created_at DESC
      LIMIT 100
    `);

    return NextResponse.json({ predictions });
  } catch (e) {
    console.error("GET /api/predictions failed:", e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
