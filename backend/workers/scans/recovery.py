"""Compatibility entry point for scan lease recovery."""

from backend.domains.scans.workers.recovery import run


if __name__ == "__main__":
    run()
