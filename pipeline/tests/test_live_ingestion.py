"""Synthetic PostgreSQL test for the registered seasonal feed. No outbound calls."""
import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from urllib.parse import urlparse

from db.connection import execute, fetch_all, fetch_one
from run_pipeline import refresh_live_snapshot, run_pipeline

PD_ID, CL_ID = 987654321, 987654322
KEYS = ("last_live_sync_at", "last_live_source", "last_live_attempt_status")

def fixture(match_id, name, status, score=None):
    return {
        "id": match_id,
        "utcDate": (datetime.now(timezone.utc) + timedelta(days=2 if status == "TIMED" else -2)).isoformat(),
        "season": {"startDate": "2026-08-01"},
        "status": status,
        "homeTeam": {"name": "Synthetic Provider Home " + name},
        "awayTeam": {"name": "Synthetic Provider Away " + name},
        "score": {"fullTime": {"home": score[0] if score else None, "away": score[1] if score else None}},
    }


def response(match):
    class Response:
        headers = {}
        def raise_for_status(self):
            pass
        def json(self):
            return {"matches": [match]}
    return Response()


class LiveIngestionTest(unittest.TestCase):
    def setUp(self):
        target = urlparse(os.environ.get("DATABASE_URL", ""))
        if os.environ.get("ONSIDE_SYNTHETIC_TEST") != "1" or target.hostname != "127.0.0.1" or target.path != "/onside_test":
            raise RuntimeError("Tests require the disposable loopback onside_test database")
        self.saved = fetch_all("SELECT * FROM system_config WHERE key=ANY(%s)", (list(KEYS),))

    def tearDown(self):
        execute("DELETE FROM matches WHERE external_id IN (%s,%s)", (f"fdorg:{PD_ID}", f"fdorg:{CL_ID}"))
        execute("DELETE FROM teams WHERE name LIKE %s", ("Synthetic Provider %",))
        execute("DELETE FROM system_config WHERE key=ANY(%s)", (list(KEYS),))
        for row in self.saved:
            execute("INSERT INTO system_config(key,value,category,description,is_secret) VALUES (%s,%s,%s,%s,%s)",
                    (row["key"],row["value"],row["category"],row["description"],row["is_secret"]))

    def metadata(self):
        return {r["key"]: r["value"] for r in fetch_all("SELECT key,value FROM system_config WHERE key=ANY(%s)", (list(KEYS),))}

    def test_success_then_partial_failure_is_atomic(self):
        with patch.dict(os.environ, {"FOOTBALL_DATA_ORG_KEY": "synthetic-test-token"}), patch("ingestion.football_data_org_loader.requests.Session") as session:
            client = session.return_value.__enter__.return_value
            client.get.side_effect = [response(fixture(PD_ID,"PD","FINISHED",(2,1))), response(fixture(CL_ID,"CL","TIMED"))]
            self.assertEqual(refresh_live_snapshot()["status"], "ingested")
            first = self.metadata()
            self.assertEqual(first["last_live_attempt_status"], "success")
            self.assertEqual(first["last_live_source"], "football-data.org")
            row = fetch_one("SELECT status,home_score,away_score FROM matches WHERE external_id=%s", (f"fdorg:{PD_ID}",))
            self.assertEqual((row["status"],row["home_score"],row["away_score"]), ("finished",2,1))
            # A partial provider refresh must never replace the complete snapshot.
            client.get.side_effect = [response(fixture(PD_ID,"PD","FINISHED",(9,9))), RuntimeError("Synthetic connection failure")]
            result = run_pipeline(skip_historical=True)
            self.assertEqual(result["steps"]["live_ingestion"]["status"], "error")
            self.assertNotIn("predictions",result["steps"])
            self.assertEqual(self.metadata()["last_live_attempt_status"], "failed")
            self.assertEqual(self.metadata()["last_live_sync_at"],first["last_live_sync_at"])
            row = fetch_one("SELECT home_score,away_score FROM matches WHERE external_id=%s", (f"fdorg:{PD_ID}",))
            self.assertEqual((row["home_score"],row["away_score"]), (2,1))

    def test_no_registered_key_fails_without_network_or_predictions(self):
        with patch("run_pipeline._config_value", return_value=""), patch("ingestion.football_data_org_loader.requests.Session") as session:
            result = run_pipeline(skip_historical=True)
            session.assert_not_called()
            self.assertEqual(result["steps"]["live_ingestion"]["status"], "error")
            self.assertNotIn("predictions",result["steps"])
            self.assertEqual(self.metadata()["last_live_attempt_status"], "failed")

if __name__ == "__main__":
    unittest.main(verbosity=2)
