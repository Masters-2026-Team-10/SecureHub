"""Compatibility entry point for the findings ingestion consumer."""

from backend.domains.findings.findings_consumer import run


if __name__ == "__main__":
    run()
