"""Compatibility entry point for scan findings-ingested events."""

from backend.domains.scans.workers.findings_ingested import run


if __name__ == "__main__":
    run()
