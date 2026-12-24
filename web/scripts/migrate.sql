-- Onside SaaS Database Schema
-- Run: psql -U postgres -d onside -f scripts/migrate.sql

-- Extensions
-- PostgreSQL 13+ provides gen_random_uuid().

-- Enum for user roles
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('super_admin', 'user');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Users table
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  name VARCHAR(255) NOT NULL,
  role user_role NOT NULL DEFAULT 'user',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- System config table (admin-managed key-value store)
CREATE TABLE IF NOT EXISTS system_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key VARCHAR(255) UNIQUE NOT NULL,
  value TEXT NOT NULL,
  category VARCHAR(100) NOT NULL DEFAULT 'general',
  description TEXT,
  is_secret BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Teams table
CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  short_name VARCHAR(10),
  country VARCHAR(100),
  logo_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Players table
CREATE TABLE IF NOT EXISTS players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  position VARCHAR(50),
  nationality VARCHAR(100),
  photo_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Matches table
CREATE TABLE IF NOT EXISTS matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id VARCHAR(100),
  competition VARCHAR(100) NOT NULL,
  season VARCHAR(20),
  match_date TIMESTAMPTZ NOT NULL,
  home_team_id UUID REFERENCES teams(id),
  away_team_id UUID REFERENCES teams(id),
  home_score INTEGER,
  away_score INTEGER,
  status VARCHAR(50) NOT NULL DEFAULT 'scheduled',
  venue VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Predictions table
CREATE TABLE IF NOT EXISTS predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  predicted_home_score DECIMAL(4,2),
  predicted_away_score DECIMAL(4,2),
  predicted_outcome VARCHAR(20) NOT NULL,
  home_win_prob DECIMAL(5,4) NOT NULL,
  draw_prob DECIMAL(5,4) NOT NULL,
  away_win_prob DECIMAL(5,4) NOT NULL,
  confidence DECIMAL(5,4) NOT NULL,
  feature_snapshot JSONB,
  model_version VARCHAR(50),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Player predictions table
CREATE TABLE IF NOT EXISTS player_predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prediction_id UUID NOT NULL REFERENCES predictions(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  goal_prob DECIMAL(5,4) NOT NULL DEFAULT 0,
  assist_prob DECIMAL(5,4) NOT NULL DEFAULT 0,
  shots_on_target_prob DECIMAL(5,4) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ID mapping table
CREATE TABLE IF NOT EXISTS id_mapping (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type VARCHAR(20) NOT NULL CHECK (entity_type IN ('team', 'player')),
  internal_id UUID NOT NULL,
  statsbomb_id VARCHAR(100),
  api_football_id VARCHAR(100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Canonical team-name registry (single source of truth for identity)
CREATE TABLE IF NOT EXISTS team_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alias VARCHAR(120) NOT NULL,
  fit_name VARCHAR(120) NOT NULL,
  source VARCHAR(50) NOT NULL DEFAULT 'team_registry',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_team_alias_source UNIQUE (alias, source)
);

-- Track record table
CREATE TABLE IF NOT EXISTS track_record (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prediction_id UUID NOT NULL REFERENCES predictions(id) ON DELETE CASCADE,
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  predicted_outcome VARCHAR(20) NOT NULL,
  actual_outcome VARCHAR(20),
  was_correct BOOLEAN,
  actual_home_score INTEGER,
  actual_away_score INTEGER,
  home_win_prob DECIMAL(5,4),
  draw_prob DECIMAL(5,4),
  away_win_prob DECIMAL(5,4),
  confidence DECIMAL(5,4),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_matches_date ON matches(match_date);
CREATE INDEX IF NOT EXISTS idx_matches_competition ON matches(competition);
CREATE INDEX IF NOT EXISTS idx_matches_status ON matches(status);
CREATE INDEX IF NOT EXISTS idx_predictions_match ON predictions(match_id);
CREATE INDEX IF NOT EXISTS idx_player_predictions_prediction ON player_predictions(prediction_id);
CREATE INDEX IF NOT EXISTS idx_players_team ON players(team_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_track_record_prediction_match ON track_record(prediction_id, match_id);
CREATE INDEX IF NOT EXISTS idx_track_record_match ON track_record(match_id);

-- Pipeline run log (honest status for the admin pipeline page)
CREATE TABLE IF NOT EXISTS pipeline_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status VARCHAR(20) NOT NULL CHECK (status IN ('running', 'success', 'failed')),
  model_version VARCHAR(50),
  fixtures_processed INTEGER,
  predictions_written INTEGER,
  track_record_synced INTEGER,
  error TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_pipeline_runs_started ON pipeline_runs(started_at);

-- Ensure the feedback (calibration) columns exist even on already-created tables.
DO $$
BEGIN
  ALTER TABLE track_record ADD COLUMN IF NOT EXISTS home_win_prob DECIMAL(5,4);
  ALTER TABLE track_record ADD COLUMN IF NOT EXISTS draw_prob DECIMAL(5,4);
  ALTER TABLE track_record ADD COLUMN IF NOT EXISTS away_win_prob DECIMAL(5,4);
  ALTER TABLE track_record ADD COLUMN IF NOT EXISTS confidence DECIMAL(5,4);
END $$;
CREATE INDEX IF NOT EXISTS idx_system_config_category ON system_config(category);
CREATE INDEX IF NOT EXISTS idx_system_config_key ON system_config(key);

-- NOTE: No seeded administrator account. Admins are provisioned manually
-- (see scripts/set-admin-password.js) so no default credentials ever ship.

-- Insert default system config
INSERT INTO system_config (key, value, category, description, is_secret) VALUES
  ('api_football_key', '', 'api_keys', 'API-Football API key for live data', true),
  ('api_football_base_url', 'https://v3.football.api-sports.io', 'api_keys', 'API-Football base URL', false),
  ('statsbomb_data_path', '/data/statsbomb', 'data', 'Path to StatsBomb open data', false),
  ('active_competitions', '["La Liga", "UEFA Champions League"]', 'competitions', 'Comma-separated list of active competitions', false),
  ('prediction_model', 'dc-sot-hybrid-w0.4-xi0.004-calib-v1', 'model', 'Active prediction model version', false),
  ('model_confidence_threshold', '0.6', 'model', 'Minimum confidence threshold to show predictions', false),
  ('pipeline_schedule_cron', '0 6 * * *', 'pipeline', 'Cron schedule for prediction pipeline (UTC)', false),
  ('maintenance_mode', 'false', 'system', 'Enable maintenance mode', false)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE matches ADD COLUMN IF NOT EXISTS odds_home NUMERIC(10,3);
ALTER TABLE matches ADD COLUMN IF NOT EXISTS odds_draw NUMERIC(10,3);
ALTER TABLE matches ADD COLUMN IF NOT EXISTS odds_away NUMERIC(10,3);
CREATE TABLE IF NOT EXISTS bet_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  market TEXT NOT NULL, pick TEXT NOT NULL, odds NUMERIC(12,3) NOT NULL,
  stake NUMERIC(12,2) NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  payout NUMERIC(12,2) NOT NULL DEFAULT 0, notes TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO system_config (key,value,category,description,is_secret) VALUES ('football_data_org_key','','api_keys','Football-data.org API key',true) ON CONFLICT (key) DO NOTHING;
