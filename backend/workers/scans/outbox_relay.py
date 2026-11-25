"""Compatibility entry point for the scan outbox relay."""

from backend.domains.scans.workers.outbox_relay import run
from backend.shared.securehub.telemetry import configure_telemetry


if __name__ == "__main__":
    configure_telemetry("scans-outbox-relay")
    run()
