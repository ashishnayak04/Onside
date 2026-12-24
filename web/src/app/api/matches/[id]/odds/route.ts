import { requireAdmin } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const body = await request.json();

    const parseOdd = (val: unknown): number | null => {
      if (val === null || val === undefined || val === "") return null;
      const n = Number(val);
      if (!Number.isFinite(n) || n <= 1.0) return NaN;
      return Math.round(n * 1000) / 1000;
    };

    const oddsHome = parseOdd(body.odds_home);
    const oddsDraw = parseOdd(body.odds_draw);
    const oddsAway = parseOdd(body.odds_away);

    if (
      (oddsHome !== null && Number.isNaN(oddsHome)) ||
      (oddsDraw !== null && Number.isNaN(oddsDraw)) ||
      (oddsAway !== null && Number.isNaN(oddsAway))
    ) {
      return NextResponse.json(
        { error: "Decimal odds must be greater than 1.00 (e.g. 2.10)" },
        { status: 400 }
      );
    }

    const updated = await queryOne(
      `UPDATE matches
       SET odds_home = $1, odds_draw = $2, odds_away = $3, updated_at = NOW()
       WHERE id = $4
       RETURNING id, odds_home, odds_draw, odds_away`,
      [oddsHome, oddsDraw, oddsAway, id]
    );

    if (!updated) {
      return NextResponse.json({ error: "Match not found" }, { status: 404 });
    }

    return NextResponse.json({ match: updated });
  } catch (e) {
    if (e instanceof Error && ["Unauthorized", "Forbidden"].includes(e.message)) return NextResponse.json({ error: e.message }, { status: e.message === "Unauthorized" ? 401 : 403 });
    console.error("PATCH /api/matches/[id]/odds failed:", e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
