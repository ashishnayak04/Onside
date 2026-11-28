export interface SuggestionInput {
  homeTeam: string;
  awayTeam: string;
  homeProb: number | null;
  drawProb: number | null;
  awayProb: number | null;
  predictedOutcome: "home_win" | "draw" | "away_win" | null;
  markets?: {
    over_2_5?: number;
    under_2_5?: number;
    btts_yes?: number;
    dc_1x?: number;
    dc_x2?: number;
  } | null;
}

export interface OneLineSuggestion {
  tag: "SAFE BET" | "SOLID LEAN" | "RISKY";
  tagClass: string;
  line: string;
}

export function getOneLineSuggestion(input: SuggestionInput): OneLineSuggestion | null {
  const { homeTeam, awayTeam, homeProb, drawProb, awayProb, predictedOutcome, markets } = input;
  if (homeProb == null || drawProb == null || awayProb == null || !predictedOutcome) {
    return null;
  }

  const hPct = Math.round(homeProb * 100);
  const dPct = Math.round(drawProb * 100);
  const aPct = Math.round(awayProb * 100);
  const topProb = Math.max(homeProb, drawProb, awayProb);

  const pickTeam =
    predictedOutcome === "home_win"
      ? `${homeTeam} Win`
      : predictedOutcome === "away_win"
      ? `${awayTeam} Win`
      : "Draw";

  // 1. Clear strong favorite -> Safe Bet on 1X2
  if (topProb >= 0.60 && predictedOutcome !== "draw") {
    const dcNote =
      predictedOutcome === "home_win" && markets?.dc_1x
        ? ` (or 1X at ${Math.round(markets.dc_1x * 100)}% very safe)`
        : predictedOutcome === "away_win" && markets?.dc_x2
        ? ` (or X2 at ${Math.round(markets.dc_x2 * 100)}% very safe)`
        : "";
    return {
      tag: "SAFE BET",
      tagClass: "bg-forest text-leaf2 border-forest2",
      line: `Back ${pickTeam} (${Math.round(topProb * 100)}%)${dcNote}`,
    };
  }

  // 2. Moderate favorite (48%-59%) -> Solid Lean, or Double Chance if safer
  if (topProb >= 0.48 && predictedOutcome !== "draw") {
    const dcProb = predictedOutcome === "home_win" ? markets?.dc_1x : markets?.dc_x2;
    const dcLabel = predictedOutcome === "home_win" ? `${homeTeam} or Draw (1X)` : `${awayTeam} or Draw (X2)`;
    if (dcProb && dcProb >= 0.72) {
      return {
        tag: "SOLID LEAN",
        tagClass: "bg-amber-50 text-flame border-amber-200",
        line: `Lean ${pickTeam} (${Math.round(topProb * 100)}%) · Safer: ${dcLabel} (${Math.round(dcProb * 100)}%)`,
      };
    }
    return {
      tag: "SOLID LEAN",
      tagClass: "bg-amber-50 text-flame border-amber-200",
      line: `Lean ${pickTeam} (${Math.round(topProb * 100)}%) — moderate risk`,
    };
  }

  // 3. Tight / Draw-heavy matchup -> check if Goals or Double Chance gives a safer angle
  if (markets?.over_2_5 && markets.over_2_5 >= 0.62) {
    return {
      tag: "RISKY",
      tagClass: "bg-red-50 text-danger2 border-red-200",
      line: `Tight 1X2 (${hPct}/${dPct}/${aPct}%) — safer angle: Over 2.5 Goals (${Math.round(markets.over_2_5 * 100)}%)`,
    };
  }
  if (markets?.under_2_5 && markets.under_2_5 >= 0.62) {
    return {
      tag: "RISKY",
      tagClass: "bg-red-50 text-danger2 border-red-200",
      line: `Tight 1X2 (${hPct}/${dPct}/${aPct}%) — safer angle: Under 2.5 Goals (${Math.round(markets.under_2_5 * 100)}%)`,
    };
  }

  return {
    tag: "RISKY",
    tagClass: "bg-red-50 text-danger2 border-red-200",
    line: `Toss-up (${hPct}/${dPct}/${aPct}%) — risky 1X2, consider skipping`,
  };
}
