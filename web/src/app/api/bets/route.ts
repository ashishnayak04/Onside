import { requireAdmin } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin();
    const { searchParams } = new URL(request.url);
    const matchId = searchParams.get("match_id");

    const bets = await query(
      `SELECT b.*, m.match_date, m.competition, m.status AS match_status,
              m.home_score, m.away_score,
              ht.name AS home_team_name, at.name AS away_team_name
       FROM bet_log b
       JOIN matches m ON b.match_id = m.id
       LEFT JOIN teams ht ON m.home_team_id = ht.id
       LEFT JOIN teams at ON m.away_team_id = at.id
       ${matchId ? "WHERE b.match_id = $1" : ""}
       ORDER BY b.created_at DESC
       LIMIT 100`,
      matchId ? [matchId] : []
    );

    const summary = await queryOne<{
      total_bets: string;
      settled_bets: string;
      won_bets: string;
      total_staked: string;
      total_payout: string;
    }>(`
      SELECT
        COUNT(*) AS total_bets,
        COUNT(*) FILTER (WHERE status IN ('won', 'lost')) AS settled_bets,
        COUNT(*) FILTER (WHERE status = 'won') AS won_bets,
        COALESCE(SUM(stake) FILTER (WHERE status IN ('won', 'lost')), 0) AS total_staked,
        COALESCE(SUM(payout) FILTER (WHERE status IN ('won', 'lost')), 0) AS total_payout
      FROM bet_log
    `);

    const staked = Number(summary?.total_staked ?? 0);
    const payout = Number(summary?.total_payout ?? 0);
    const profit = payout - staked;
    const roi = staked > 0 ? (profit / staked) * 100 : 0;

    return NextResponse.json({
      bets,
      summary: {
        total_bets: parseInt(summary?.total_bets ?? "0", 10),
        settled_bets: parseInt(summary?.settled_bets ?? "0", 10),
        won_bets: parseInt(summary?.won_bets ?? "0", 10),
        total_staked: Math.round(staked * 100) / 100,
        total_payout: Math.round(payout * 100) / 100,
        profit: Math.round(profit * 100) / 100,
        roi: Math.round(roi * 10) / 10,
      },
    });
  } catch (e) {
    if (e instanceof Error && ["Unauthorized", "Forbidden"].includes(e.message)) return NextResponse.json({ error: e.message }, { status: e.message === "Unauthorized" ? 401 : 403 });
    console.error("GET /api/bets failed:", e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireAdmin();
    const body = await request.json();
    const matchId = String(body.match_id ?? "").trim();
    const market = String(body.market ?? "1X2").trim();
    const pick = String(body.pick ?? "").trim();
    const odds = Number(body.odds);
    const stake = Number(body.stake);
    const notes = body.notes ? String(body.notes).trim() : null;

    if (!matchId || !pick || !Number.isFinite(odds) || odds <= 1.0 || !Number.isFinite(stake) || stake <= 0) {
      return NextResponse.json(
        { error: "Valid match_id, pick, odds (>1.00), and stake (>0) are required" },
        { status: 400 }
      );
    }

    const row = await queryOne(
      `INSERT INTO bet_log (match_id, market, pick, odds, stake, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [matchId, market, pick, Math.round(odds * 1000) / 1000, Math.round(stake * 100) / 100, notes]
    );

    return NextResponse.json({ bet: row }, { status: 201 });
  } catch (e) {
    if (e instanceof Error && ["Unauthorized", "Forbidden"].includes(e.message)) return NextResponse.json({ error: e.message }, { status: e.message === "Unauthorized" ? 401 : 403 });
    console.error("POST /api/bets failed:", e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await requireAdmin();
    const body = await request.json();
    const id = String(body.id ?? "").trim();
    const status = String(body.status ?? "").trim();
    if (!id || !["pending", "won", "lost", "void"].includes(status)) {
      return NextResponse.json({ error: "Invalid bet id or status" }, { status: 400 });
    }

    const existing = await queryOne<{ odds: number; stake: number }>(
      "SELECT odds, stake FROM bet_log WHERE id = $1",
      [id]
    );
    if (!existing) {
      return NextResponse.json({ error: "Bet not found" }, { status: 404 });
    }

    const payout =
      status === "won"
        ? Math.round(Number(existing.stake) * Number(existing.odds) * 100) / 100
        : status === "void"
        ? Number(existing.stake)
        : 0;

    const updated = await queryOne(
      `UPDATE bet_log SET status = $1, payout = $2 WHERE id = $3 RETURNING *`,
      [status, payout, id]
    );

    return NextResponse.json({ bet: updated });
  } catch (e) {
    if (e instanceof Error && ["Unauthorized", "Forbidden"].includes(e.message)) return NextResponse.json({ error: e.message }, { status: e.message === "Unauthorized" ? 401 : 403 });
    console.error("PATCH /api/bets failed:", e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
