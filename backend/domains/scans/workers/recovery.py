"""Recover expired scanner leases and publish due retry jobs."""

from __future__ import annotations

import logging
import os
import time

from backend.domains.scans.orchestration import recover_expired_attempts

logger = logging.getLogger(__name__)


def run() -> None:
    """Poll PostgreSQL; row locks and skip-locked allow safe multiple replicas."""

    interval = max(1, int(os.getenv("SCAN_RECOVERY_INTERVAL_SECONDS", "10")))
    while True:
        try:
            recovered = recover_expired_attempts()
            if recovered:
                logger.info("recovery processed transitions", extra={"count": recovered})
        except Exception as exc:
            logger.warning("scan recovery error", extra={"error_type": type(exc).__name__})
        time.sleep(interval)


if __name__ == "__main__":
    run()

