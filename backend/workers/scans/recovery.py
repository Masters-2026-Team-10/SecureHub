"""Compatibility entry point for scan lease recovery."""

from backend.domains.scans.workers.recovery import run
from backend.shared.securehub.telemetry import configure_telemetry


if __name__ == "__main__":
    configure_telemetry("scans-recovery")
    run()
