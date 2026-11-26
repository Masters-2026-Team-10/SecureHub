"""Compatibility entry point for the findings ingestion consumer."""

from backend.domains.findings.findings_consumer import run
from backend.shared.securehub.telemetry import configure_telemetry


if __name__ == "__main__":
    configure_telemetry("findings-consumer")
    run()
