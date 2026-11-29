"""Continuous background scheduler for the Onside prediction pipeline.

Runs ``run_pipeline.py --skip-historical`` on a fixed interval (default:
every 30 minutes) so live fixtures, yesterday's finished scores, track record,
and RL feedback stay continuously up to date.

Usage
-----
    python auto_sync.py                  # sync every 30 minutes
    python auto_sync.py --interval 15    # sync every 15 minutes
"""

from __future__ import annotations

import argparse
import logging
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from run_pipeline import run_pipeline

log = logging.getLogger("auto_sync")


def _load_db_url_from_web_env() -> None:
    if os.environ.get("DATABASE_URL"):
        return
    env_file = Path(__file__).resolve().parent.parent / "web" / ".env.local"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        if line.startswith("DATABASE_URL="):
            os.environ["DATABASE_URL"] = line.split("=", 1)[1].strip()
            break


def main() -> None:
    parser = argparse.ArgumentParser(description="Continuous Onside pipeline runner")
    parser.add_argument(
        "--interval",
        type=int,
        default=30,
        help="Minutes between pipeline syncs (default: 30)",
    )
    args = parser.parse_args()

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(name)s] %(levelname)s %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )

    _load_db_url_from_web_env()
    interval_sec = max(5, args.interval) * 60
    log.info("Starting continuous pipeline sync (every %d min)", max(5, args.interval))

    while True:
        try:
            summary = run_pipeline(skip_historical=True, skip_live=False)
            log.info(
                "Sync finished in %ss | preds=%s | track_synced=%s",
                summary.get("elapsed_seconds"),
                summary.get("steps", {}).get("predictions", {}).get("written"),
                summary.get("steps", {}).get("track_record", {}).get("synced"),
            )
        except Exception as exc:
            log.error("Continuous sync iteration failed: %s", exc)
        log.info("Sleeping %d minutes until next sync...", max(5, args.interval))
        time.sleep(interval_sec)


if __name__ == "__main__":
    main()
