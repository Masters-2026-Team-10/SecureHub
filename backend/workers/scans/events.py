"""Compatibility entry point for scan findings-ingested events."""

from backend.domains.scans.workers.findings_ingested import run
from backend.shared.securehub.telemetry import configure_telemetry


if __name__ == "__main__":
    configure_telemetry("scans-events")
    run()
