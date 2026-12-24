import { query, queryOne } from "@/lib/db";

export interface FixtureWithPrediction {
  id: string;
  competition: string;
  season: string | null;
  match_date: string;
  status: string;
  venue: string | null;
  home_team_id: string;
  away_team_id: string;
  home_team_name: string;
  home_short: string | null;
  home_logo: string | null;
  away_team_name: string;
  away_short: string | null;
  away_logo: string | null;
  home_score: number | null;
  away_score: number | null;
  odds_home: number | null;
  odds_draw: number | null;
  odds_away: number | null;
  predicted_outcome: "home_win" | "draw" | "away_win" | null;
  predicted_home_score: number | null;
  predicted_away_score: number | null;
  home_win_prob: number | null;
  draw_prob: number | null;
  away_win_prob: number | null;
  confidence: number | null;
  model_version: string | null;
  most_likely_score: [number, number] | null;
  most_likely_score_prob: number | null;
  markets: {
    over_2_5?: number;
    under_2_5?: number;
    btts_yes?: number;
    dc_1x?: number;
    dc_x2?: number;
  } | null;
}

export interface ExplainData {
  home_form: {
    pts: number;
    w: number;
    d: number;
    l: number;
    gf: number;
    ga: number;
    matches: number;
    last10_pts: number;
  };
  away_form: {
    pts: number;
    w: number;
    d: number;
    l: number;
    gf: number;
    ga: number;
    matches: number;
    last10_pts: number;
  };
  h2h: {
    matches: number;
    home_wins: number;
    draws: number;
    away_wins: number;
    avg_goals: number;
  };
  rest_days: {
    home: number;
    away: number;
  };
  splits: {
    home_avg_gf: number;
    home_avg_ga: number;
    home_win_rate: number;
    home_matches: number;
    away_avg_gf: number;
    away_avg_ga: number;
    away_win_rate: number;
    away_matches: number;
  };
  drivers: string[];
}

export interface FeatureSnapshot {
  lambda?: number;
  mu?: number;
  blend_w?: number;
  recency_xi?: number;
  temperature?: number;
  market_blend_w?: number;
  rl_adjustment?: { home_mult: number; away_mult: number };
  most_likely_score?: [number, number];
  most_likely_score_prob?: number;
  score_matrix?: number[][];
  markets?: {
    over_2_5: number;
    under_2_5: number;
    btts_yes: number;
    btts_no: number;
    dc_1x: number;
    dc_x2: number;
    dc_12: number;
  };
  fair_odds?: { home: number; draw: number; away: number };
  market_probs?: [number, number, number];
  explain?: ExplainData;
  engineered?: Record<string, number | string | boolean>;
}

export interface RLStats {
  matches_scored: number;
  hits: number;
  misses: number;
  total_reward: number;
  avg_reward: number;
  avg_brier: number;
  teams_adjusted: number;
}

export interface BetLogRow {
  id: string;
  match_id: string;
  market: string;
  pick: string;
  odds: number;
  stake: number;
  status: "pending" | "won" | "lost" | "void";
  payout: number;
  notes: string | null;
  created_at: string;
  home_team_name?: string;
  away_team_name?: string;
  competition?: string;
}

export interface PlayerPropRow {
  id: string;
  player_id: string;
  player_name: string;
  team_name: string | null;
  position: string | null;
  goal_prob: number;
  assist_prob: number;
  shots_on_target_prob: number;
}

export interface TrackRecordRow {
  id: string;
  prediction_id: string;
  match_id: string;
  predicted_outcome: string;
  actual_outcome: string | null;
  was_correct: boolean | null;
  actual_home_score: number | null;
  actual_away_score: number | null;
  home_win_prob: number | null;
  draw_prob: number | null;
  away_win_prob: number | null;
  confidence: number | null;
  competition: string;
  match_date: string;
  home_team_name: string;
  away_team_name: string;
  predicted_home_score: number | null;
  predicted_away_score: number | null;
}

export interface HubSummary {
  total_tracked: number;
  correct_tracked: number;
  accuracy: number;
  scheduled_count: number;
  predicted_count: number;
  last_run_at: string | null;
  model_version: string | null;
  last_live_sync_at: string | null;
  last_live_source: string | null;
  last_live_attempt_status: string | null;
}

export async function getHubSummary(): Promise<HubSummary> {
  try {
    const [tr, sched, latest, live] = await Promise.all([
      queryOne<{ total: string; correct: string; acc: string | null }>(`
        SELECT COUNT(*) FILTER (WHERE was_correct IS NOT NULL) AS total,
               COUNT(*) FILTER (WHERE was_correct = true) AS correct,
               ROUND(COUNT(*) FILTER (WHERE was_correct = true)::decimal / NULLIF(COUNT(*) FILTER (WHERE was_correct IS NOT NULL), 0) * 100, 1) AS acc
        FROM track_record
      `),
      queryOne<{ total_sched: string; with_pred: string }>(`
        SELECT
          COUNT(*) AS total_sched,
          COUNT(*) FILTER (
            WHERE EXISTS (SELECT 1 FROM predictions p WHERE p.match_id = m.id)
          ) AS with_pred
        FROM matches m
        WHERE m.status = 'scheduled'
          AND m.match_date >= NOW()
      `),
      queryOne<{ finished_at: string | null; model_version: string | null }>(`
        SELECT finished_at, model_version
        FROM pipeline_runs
        WHERE status = 'success'
        ORDER BY finished_at DESC NULLS LAST
        LIMIT 1
      `),
      queryOne<{ synced: string | null; source: string | null; attempt: string | null }>("SELECT MAX(value) FILTER (WHERE key='last_live_sync_at') AS synced, MAX(value) FILTER (WHERE key='last_live_source') AS source, MAX(value) FILTER (WHERE key='last_live_attempt_status') AS attempt FROM system_config WHERE key IN ('last_live_sync_at','last_live_source','last_live_attempt_status')"),
    ]);

    return {
      total_tracked: parseInt(tr?.total ?? "0", 10),
      correct_tracked: parseInt(tr?.correct ?? "0", 10),
      accuracy: parseFloat(tr?.acc ?? "0") || 0,
      scheduled_count: parseInt(sched?.total_sched ?? "0", 10),
      predicted_count: parseInt(sched?.with_pred ?? "0", 10),
      last_run_at: latest?.finished_at ?? null,
      model_version: latest?.model_version ?? null,
      last_live_sync_at: live?.synced ?? null,
      last_live_source: live?.source ?? null,
      last_live_attempt_status: live?.attempt ?? null,
    };
  } catch (e) {
    console.error("getHubSummary failed:", e);
    throw new Error("Matchday data unavailable");
  }
}

export async function getMatchdayFixtures(limit = 250): Promise<FixtureWithPrediction[]> {
  try {
    const rows = await query<Record<string, unknown>>(`
      SELECT m.id, m.competition, m.season, m.match_date, m.status, m.venue,
             m.home_team_id, m.away_team_id,
             ht.name AS home_team_name, ht.short_name AS home_short, ht.logo_url AS home_logo,
             at.name AS away_team_name, at.short_name AS away_short, at.logo_url AS away_logo,
             m.home_score, m.away_score,
             m.odds_home, m.odds_draw, m.odds_away,
             p.predicted_outcome, p.predicted_home_score, p.predicted_away_score,
             p.home_win_prob, p.draw_prob, p.away_win_prob, p.confidence, p.model_version,
             p.feature_snapshot->'most_likely_score' AS most_likely_score,
             (p.feature_snapshot->>'most_likely_score_prob')::float AS most_likely_score_prob,
             p.feature_snapshot->'markets' AS markets
      FROM matches m
      LEFT JOIN teams ht ON m.home_team_id = ht.id
      LEFT JOIN teams at ON m.away_team_id = at.id
      LEFT JOIN LATERAL (
        SELECT predicted_outcome, predicted_home_score, predicted_away_score,
               home_win_prob, draw_prob, away_win_prob, confidence, model_version,
               feature_snapshot
        FROM predictions
        WHERE match_id = m.id AND created_at < m.match_date
        ORDER BY created_at DESC
        LIMIT 1
      ) p ON TRUE
      WHERE m.status = 'scheduled'
        AND m.match_date >= NOW()
      ORDER BY m.match_date ASC
      LIMIT $1
    `, [limit]);

    return rows.map((r) => ({
      id: String(r.id),
      competition: String(r.competition ?? ""),
      season: r.season ? String(r.season) : null,
      match_date: String(r.match_date),
      status: String(r.status),
      venue: r.venue ? String(r.venue) : null,
      home_team_id: String(r.home_team_id),
      away_team_id: String(r.away_team_id),
      home_team_name: String(r.home_team_name ?? "TBD"),
      home_short: r.home_short ? String(r.home_short) : null,
      home_logo: r.home_logo ? String(r.home_logo) : null,
      away_team_name: String(r.away_team_name ?? "TBD"),
      away_short: r.away_short ? String(r.away_short) : null,
      away_logo: r.away_logo ? String(r.away_logo) : null,
      home_score: r.home_score !== null ? Number(r.home_score) : null,
      away_score: r.away_score !== null ? Number(r.away_score) : null,
      odds_home: r.odds_home !== null ? Number(r.odds_home) : null,
      odds_draw: r.odds_draw !== null ? Number(r.odds_draw) : null,
      odds_away: r.odds_away !== null ? Number(r.odds_away) : null,
      predicted_outcome: (r.predicted_outcome as FixtureWithPrediction["predicted_outcome"]) ?? null,
      predicted_home_score: r.predicted_home_score !== null ? Number(r.predicted_home_score) : null,
      predicted_away_score: r.predicted_away_score !== null ? Number(r.predicted_away_score) : null,
      home_win_prob: r.home_win_prob !== null ? Number(r.home_win_prob) : null,
      draw_prob: r.draw_prob !== null ? Number(r.draw_prob) : null,
      away_win_prob: r.away_win_prob !== null ? Number(r.away_win_prob) : null,
      confidence: r.confidence !== null ? Number(r.confidence) : null,
      model_version: r.model_version ? String(r.model_version) : null,
      most_likely_score: Array.isArray(r.most_likely_score) && r.most_likely_score.length === 2
        ? [Number(r.most_likely_score[0]), Number(r.most_likely_score[1])]
        : null,
      most_likely_score_prob: r.most_likely_score_prob !== null ? Number(r.most_likely_score_prob) : null,
      markets: (r.markets as FixtureWithPrediction["markets"]) ?? null,
    }));
  } catch (e) {
    console.error("getMatchdayFixtures failed:", e);
    throw new Error("Fixtures unavailable");
  }
}

export async function getRecentResults(limit = 20): Promise<FixtureWithPrediction[]> {
  try {
    const rows = await query<Record<string, unknown>>(`
      SELECT m.id, m.competition, m.season, m.match_date, m.status, m.venue,
             m.home_team_id, m.away_team_id,
             ht.name AS home_team_name, ht.short_name AS home_short, ht.logo_url AS home_logo,
             at.name AS away_team_name, at.short_name AS away_short, at.logo_url AS away_logo,
             m.home_score, m.away_score,
             m.odds_home, m.odds_draw, m.odds_away,
             p.predicted_outcome, p.predicted_home_score, p.predicted_away_score,
             p.home_win_prob, p.draw_prob, p.away_win_prob, p.confidence, p.model_version,
             p.feature_snapshot->'most_likely_score' AS most_likely_score,
             (p.feature_snapshot->>'most_likely_score_prob')::float AS most_likely_score_prob,
             p.feature_snapshot->'markets' AS markets
      FROM matches m
      LEFT JOIN teams ht ON m.home_team_id = ht.id
      LEFT JOIN teams at ON m.away_team_id = at.id
      LEFT JOIN LATERAL (
        SELECT predicted_outcome, predicted_home_score, predicted_away_score,
               home_win_prob, draw_prob, away_win_prob, confidence, model_version,
               feature_snapshot
        FROM predictions
        WHERE match_id = m.id AND created_at < m.match_date
        ORDER BY created_at DESC
        LIMIT 1
      ) p ON TRUE
      WHERE m.status = 'finished'
        AND m.home_score IS NOT NULL
        AND m.away_score IS NOT NULL
      ORDER BY m.match_date DESC
      LIMIT $1
    `, [limit]);

    return rows.map((r) => ({
      id: String(r.id),
      competition: String(r.competition ?? ""),
      season: r.season ? String(r.season) : null,
      match_date: String(r.match_date),
      status: String(r.status),
      venue: r.venue ? String(r.venue) : null,
      home_team_id: String(r.home_team_id),
      away_team_id: String(r.away_team_id),
      home_team_name: String(r.home_team_name ?? "TBD"),
      home_short: r.home_short ? String(r.home_short) : null,
      home_logo: r.home_logo ? String(r.home_logo) : null,
      away_team_name: String(r.away_team_name ?? "TBD"),
      away_short: r.away_short ? String(r.away_short) : null,
      away_logo: r.away_logo ? String(r.away_logo) : null,
      home_score: r.home_score !== null ? Number(r.home_score) : null,
      away_score: r.away_score !== null ? Number(r.away_score) : null,
      odds_home: r.odds_home !== null ? Number(r.odds_home) : null,
      odds_draw: r.odds_draw !== null ? Number(r.odds_draw) : null,
      odds_away: r.odds_away !== null ? Number(r.odds_away) : null,
      predicted_outcome: (r.predicted_outcome as FixtureWithPrediction["predicted_outcome"]) ?? null,
      predicted_home_score: r.predicted_home_score !== null ? Number(r.predicted_home_score) : null,
      predicted_away_score: r.predicted_away_score !== null ? Number(r.predicted_away_score) : null,
      home_win_prob: r.home_win_prob !== null ? Number(r.home_win_prob) : null,
      draw_prob: r.draw_prob !== null ? Number(r.draw_prob) : null,
      away_win_prob: r.away_win_prob !== null ? Number(r.away_win_prob) : null,
      confidence: r.confidence !== null ? Number(r.confidence) : null,
      model_version: r.model_version ? String(r.model_version) : null,
      most_likely_score: Array.isArray(r.most_likely_score) && r.most_likely_score.length === 2
        ? [Number(r.most_likely_score[0]), Number(r.most_likely_score[1])]
        : null,
      most_likely_score_prob: r.most_likely_score_prob !== null ? Number(r.most_likely_score_prob) : null,
      markets: (r.markets as FixtureWithPrediction["markets"]) ?? null,
    }));
  } catch (e) {
    console.error("getRecentResults failed:", e);
    throw new Error("Results unavailable");
  }
}

export async function getMatchDetail(id: string) {
  try {
    const [match, prediction] = await Promise.all([
      queryOne<Record<string, unknown>>(`
        SELECT m.*, ht.name AS home_team_name, ht.short_name AS home_short, ht.logo_url AS home_logo,
               at.name AS away_team_name, at.short_name AS away_short, at.logo_url AS away_logo
        FROM matches m
        LEFT JOIN teams ht ON m.home_team_id = ht.id
        LEFT JOIN teams at ON m.away_team_id = at.id
        WHERE m.id = $1
      `, [id]),
      queryOne<Record<string, unknown>>(`
        SELECT * FROM predictions
        WHERE match_id = $1
        ORDER BY created_at DESC
        LIMIT 1
      `, [id]),
    ]);

    if (!match) return null;

    let playerPredictions: PlayerPropRow[] = [];
    if (prediction) {
      const ppRows = await query<Record<string, unknown>>(`
        SELECT pp.id, pp.player_id, pl.name AS player_name, t.name AS team_name,
               pl.position, pp.goal_prob, pp.assist_prob, pp.shots_on_target_prob
        FROM player_predictions pp
        JOIN players pl ON pp.player_id = pl.id
        LEFT JOIN teams t ON pl.team_id = t.id
        WHERE pp.prediction_id = $1
        ORDER BY pp.goal_prob DESC
      `, [prediction.id]);

      playerPredictions = ppRows.map((r) => ({
        id: String(r.id),
        player_id: String(r.player_id),
        player_name: String(r.player_name),
        team_name: r.team_name ? String(r.team_name) : null,
        position: r.position ? String(r.position) : null,
        goal_prob: Number(r.goal_prob ?? 0),
        assist_prob: Number(r.assist_prob ?? 0),
        shots_on_target_prob: Number(r.shots_on_target_prob ?? 0),
      }));
    }

    return {
      match: {
        id: String(match.id),
        competition: String(match.competition ?? ""),
        season: match.season ? String(match.season) : null,
        match_date: String(match.match_date),
        status: String(match.status),
        venue: match.venue ? String(match.venue) : null,
        home_team_id: String(match.home_team_id),
        home_team_name: String(match.home_team_name ?? "TBD"),
        home_short: match.home_short ? String(match.home_short) : null,
        home_logo: match.home_logo ? String(match.home_logo) : null,
        away_team_id: String(match.away_team_id),
        away_team_name: String(match.away_team_name ?? "TBD"),
        away_short: match.away_short ? String(match.away_short) : null,
        away_logo: match.away_logo ? String(match.away_logo) : null,
        home_score: match.home_score !== null ? Number(match.home_score) : null,
        away_score: match.away_score !== null ? Number(match.away_score) : null,
        odds_home: match.odds_home !== null ? Number(match.odds_home) : null,
        odds_draw: match.odds_draw !== null ? Number(match.odds_draw) : null,
        odds_away: match.odds_away !== null ? Number(match.odds_away) : null,
      },
      prediction: prediction
        ? {
            id: String(prediction.id),
            predicted_home_score: Number(prediction.predicted_home_score ?? 0),
            predicted_away_score: Number(prediction.predicted_away_score ?? 0),
            predicted_outcome: String(prediction.predicted_outcome) as "home_win" | "draw" | "away_win",
            home_win_prob: Number(prediction.home_win_prob ?? 0),
            draw_prob: Number(prediction.draw_prob ?? 0),
            away_win_prob: Number(prediction.away_win_prob ?? 0),
            confidence: Number(prediction.confidence ?? 0),
            model_version: prediction.model_version ? String(prediction.model_version) : null,
            feature_snapshot: (prediction.feature_snapshot as FeatureSnapshot | null) ?? null,
          }
        : null,
      playerPredictions,
    };
  } catch (e) {
    console.error("getMatchDetail failed:", e);
    throw new Error("Match details unavailable");
  }
}

export async function getTrackRecordData(limit = 200): Promise<{
  records: TrackRecordRow[];
  stats: {
    total: number;
    correct: number;
    accuracy: number;
    avg_confidence: number;
    draw_calls: number;
    by_competition: { competition: string; total: number; correct: number; accuracy: number }[];
  };
}> {
  try {
    const [rows, overall, byComp] = await Promise.all([
      query<Record<string, unknown>>(`
        SELECT tr.*, m.competition, m.match_date,
               ht.name AS home_team_name, at.name AS away_team_name,
               p.predicted_home_score, p.predicted_away_score
        FROM track_record tr
        JOIN matches m ON tr.match_id = m.id
        LEFT JOIN teams ht ON m.home_team_id = ht.id
        LEFT JOIN teams at ON m.away_team_id = at.id
        JOIN predictions p ON tr.prediction_id = p.id
        ORDER BY m.match_date DESC
        LIMIT $1
      `, [limit]),
      queryOne<{
        total: string;
        correct: string;
        accuracy: string | null;
        avg_conf: string | null;
        draw_calls: string;
      }>(`
        SELECT COUNT(*) AS total,
               COUNT(*) FILTER (WHERE was_correct = true) AS correct,
               ROUND(COUNT(*) FILTER (WHERE was_correct = true)::decimal / NULLIF(COUNT(*), 0) * 100, 1) AS accuracy,
               ROUND(AVG(confidence) * 100, 1) AS avg_conf,
               COUNT(*) FILTER (WHERE predicted_outcome = 'draw') AS draw_calls
        FROM track_record
      `),
      query<{ competition: string; total: string; correct: string; accuracy: string | null }>(`
        SELECT m.competition,
               COUNT(*) AS total,
               COUNT(*) FILTER (WHERE tr.was_correct = true) AS correct,
               ROUND(COUNT(*) FILTER (WHERE tr.was_correct = true)::decimal / NULLIF(COUNT(*), 0) * 100, 1) AS accuracy
        FROM track_record tr
        JOIN matches m ON tr.match_id = m.id
        GROUP BY m.competition
        ORDER BY COUNT(*) DESC
      `),
    ]);

    return {
      records: rows.map((r) => ({
        id: String(r.id),
        prediction_id: String(r.prediction_id),
        match_id: String(r.match_id),
        predicted_outcome: String(r.predicted_outcome),
        actual_outcome: r.actual_outcome ? String(r.actual_outcome) : null,
        was_correct: r.was_correct !== null ? Boolean(r.was_correct) : null,
        actual_home_score: r.actual_home_score !== null ? Number(r.actual_home_score) : null,
        actual_away_score: r.actual_away_score !== null ? Number(r.actual_away_score) : null,
        home_win_prob: r.home_win_prob !== null ? Number(r.home_win_prob) : null,
        draw_prob: r.draw_prob !== null ? Number(r.draw_prob) : null,
        away_win_prob: r.away_win_prob !== null ? Number(r.away_win_prob) : null,
        confidence: r.confidence !== null ? Number(r.confidence) : null,
        competition: String(r.competition ?? ""),
        match_date: String(r.match_date),
        home_team_name: String(r.home_team_name ?? "TBD"),
        away_team_name: String(r.away_team_name ?? "TBD"),
        predicted_home_score: r.predicted_home_score !== null ? Number(r.predicted_home_score) : null,
        predicted_away_score: r.predicted_away_score !== null ? Number(r.predicted_away_score) : null,
      })),
      stats: {
        total: parseInt(overall?.total ?? "0", 10),
        correct: parseInt(overall?.correct ?? "0", 10),
        accuracy: parseFloat(overall?.accuracy ?? "0") || 0,
        avg_confidence: parseFloat(overall?.avg_conf ?? "0") || 0,
        draw_calls: parseInt(overall?.draw_calls ?? "0", 10),
        by_competition: byComp.map((c) => ({
          competition: String(c.competition),
          total: parseInt(c.total, 10),
          correct: parseInt(c.correct, 10),
          accuracy: parseFloat(c.accuracy ?? "0") || 0,
        })),
      },
    };
  } catch (e) {
    console.error("getTrackRecordData failed:", e);
    return {
      records: [],
      stats: { total: 0, correct: 0, accuracy: 0, avg_confidence: 0, draw_calls: 0, by_competition: [] },
    };
  }
}

export async function getRLStats(): Promise<RLStats | null> {
  try {
    const row = await queryOne<{ value: string }>(
      "SELECT value FROM system_config WHERE key = 'model_rl_stats'"
    );
    if (!row?.value) return null;
    return JSON.parse(row.value) as RLStats;
  } catch (e) {
    console.error("getRLStats failed:", e);
    return null;
  }
}

export async function getBetLog(matchId?: string): Promise<{
  bets: BetLogRow[];
  summary: {
    total_bets: number;
    settled_bets: number;
    won_bets: number;
    total_staked: number;
    total_payout: number;
    profit: number;
    roi: number;
  };
}> {
  try {
    const [rows, sum] = await Promise.all([
      query<Record<string, unknown>>(
        `SELECT b.*, m.competition, ht.name AS home_team_name, at.name AS away_team_name
         FROM bet_log b
         JOIN matches m ON b.match_id = m.id
         LEFT JOIN teams ht ON m.home_team_id = ht.id
         LEFT JOIN teams at ON m.away_team_id = at.id
         ${matchId ? "WHERE b.match_id = $1" : ""}
         ORDER BY b.created_at DESC
         LIMIT 100`,
        matchId ? [matchId] : []
      ),
      queryOne<Record<string, string>>(`
        SELECT
          COUNT(*) AS total_bets,
          COUNT(*) FILTER (WHERE status IN ('won', 'lost')) AS settled_bets,
          COUNT(*) FILTER (WHERE status = 'won') AS won_bets,
          COALESCE(SUM(stake) FILTER (WHERE status IN ('won', 'lost')), 0) AS total_staked,
          COALESCE(SUM(payout) FILTER (WHERE status IN ('won', 'lost')), 0) AS total_payout
        FROM bet_log
      `),
    ]);

    const staked = Number(sum?.total_staked ?? 0);
    const payout = Number(sum?.total_payout ?? 0);
    const profit = payout - staked;
    const roi = staked > 0 ? (profit / staked) * 100 : 0;

    return {
      bets: rows.map((r) => ({
        id: String(r.id),
        match_id: String(r.match_id),
        market: String(r.market),
        pick: String(r.pick),
        odds: Number(r.odds),
        stake: Number(r.stake),
        status: String(r.status) as BetLogRow["status"],
        payout: Number(r.payout ?? 0),
        notes: r.notes ? String(r.notes) : null,
        created_at: String(r.created_at),
        home_team_name: r.home_team_name ? String(r.home_team_name) : undefined,
        away_team_name: r.away_team_name ? String(r.away_team_name) : undefined,
        competition: r.competition ? String(r.competition) : undefined,
      })),
      summary: {
        total_bets: parseInt(sum?.total_bets ?? "0", 10),
        settled_bets: parseInt(sum?.settled_bets ?? "0", 10),
        won_bets: parseInt(sum?.won_bets ?? "0", 10),
        total_staked: Math.round(staked * 100) / 100,
        total_payout: Math.round(payout * 100) / 100,
        profit: Math.round(profit * 100) / 100,
        roi: Math.round(roi * 10) / 10,
      },
    };
  } catch (e) {
    console.error("getBetLog failed:", e);
    return {
      bets: [],
      summary: { total_bets: 0, settled_bets: 0, won_bets: 0, total_staked: 0, total_payout: 0, profit: 0, roi: 0 },
    };
  }
}
