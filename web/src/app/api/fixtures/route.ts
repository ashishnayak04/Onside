import { NextRequest, NextResponse } from "next/server";
import { getMatchdayFixtures } from "@/lib/queries";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const limitParam = parseInt(searchParams.get("limit") || "100", 10);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 600) : 100;
    const matches = await getMatchdayFixtures(limit);
    return NextResponse.json({ matches });
  } catch (e) {
    console.error("GET /api/fixtures failed:", e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
