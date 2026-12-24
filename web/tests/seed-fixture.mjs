// Dedicated, disposable CI test database only.
import pg from "pg";
import bcrypt from "bcryptjs";
import { readFile } from "node:fs/promises";
const url = process.env.DATABASE_URL;
if (!url || process.env.ONSIDE_SYNTHETIC_TEST !== "1" || new URL(url).hostname !== "127.0.0.1" || new URL(url).pathname !== "/onside_test") throw new Error("Refusing non-disposable synthetic database");
const db = new pg.Client({connectionString:url});
await db.connect();
try {
  await db.query(await readFile(new URL("../scripts/migrate.sql", import.meta.url), "utf8"));
  await db.query(await readFile(new URL("../../pipeline/db/schema_additions.sql", import.meta.url), "utf8"));
  const a = "11111111-1111-1111-1111-111111111111", b = "22222222-2222-2222-2222-222222222222";
  await db.query("INSERT INTO teams(id,name,short_name) VALUES ($1,'Demo Rovers','DRO'),($2,'Demo City','DCI') ON CONFLICT DO NOTHING",[a,b]);
  await db.query("INSERT INTO matches(id,home_team_id,away_team_id,competition,match_date,status,home_score,away_score) VALUES ('33333333-3333-3333-3333-333333333333',$1,$2,'La Liga',now()+interval '1 day','scheduled',null,null), ('44444444-4444-4444-4444-444444444444',$2,$1,'La Liga',now()-interval '1 day','finished',2,1) ON CONFLICT DO NOTHING",[a,b]);
  await db.query("INSERT INTO predictions(match_id,predicted_home_score,predicted_away_score,predicted_outcome,home_win_prob,draw_prob,away_win_prob,confidence,model_version) SELECT '33333333-3333-3333-3333-333333333333',1,0,'home_win',.5,.3,.2,.5,'synthetic-test' WHERE NOT EXISTS(SELECT 1 FROM predictions WHERE match_id='33333333-3333-3333-3333-333333333333')");
  await db.query("INSERT INTO users(email,password_hash,name,role) VALUES ('fixture@example.invalid',$1,'Fixture admin','super_admin') ON CONFLICT(email) DO NOTHING",[await bcrypt.hash("temporary-fixture-not-real",8)]);
  await db.query("INSERT INTO system_config(key,value,category,is_secret) VALUES ('last_live_source','Synthetic test fixture only','pipeline',false) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value");
} finally { await db.end(); }
