# Onside deployment gate

Onside is football analytics, not a prediction guarantee or wagering service. The fixture feed is not push/live; the scheduled worker runs roughly every two hours. Public pages are read-only. Only authenticated active administrators can access pipeline operations and global data mutations.

- Node 24, PostgreSQL 13+ (16 recommended), Python 3.13.
- Set DATABASE_URL to your private DB, APP_ORIGIN to the canonical HTTPS origin, and JWT_SECRET to a unique randomly generated secret of at least 32 characters.
- Back up existing databases. Apply web/scripts/migrate.sql then pipeline/db/schema_additions.sql. Provision the administrator using the existing set-admin-password.js script, not default credentials.
- In web run npm ci, npm run build, npm start. Serve HTTPS.
- Configure FOOTBALL_DATA_ORG_KEY in the private worker environment; initialize historical training data before the recurring --skip-historical job. Do not advertise unsupported leagues.
- Web spawning is disabled by default; local self-hosting only may explicitly enable it using ENABLE_LOCAL_PIPELINE=true and PIPELINE_PYTHON pointing to an installed interpreter.
- CI uses disposable synthetic data. Never promote this dataset to production.
- Before public launch verify one current fixture and one final score against the provider and official competition match centre; verify scheduled refresh, HTTPS cookies, backup/recovery and logs on the chosen host.
