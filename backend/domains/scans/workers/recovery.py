"""Recover expired scanner leases and publish due retry jobs."""

from __future__ import annotations

import os
import time

from backend.domains.scans.orchestration import recover_expired_attempts


def run() -> None:
    """Poll PostgreSQL; row locks and skip-locked allow safe multiple replicas."""

    interval = max(1, int(os.getenv("SCAN_RECOVERY_INTERVAL_SECONDS", "10")))
    while True:
        try:
            recovered = recover_expired_attempts()
            if recovered:
                print(f"recovery processed {recovered} transition(s)", flush=True)
        except Exception as exc:
            print(f"scan recovery error ({type(exc).__name__})", flush=True)
        time.sleep(interval)


if __name__ == "__main__":
    run()

