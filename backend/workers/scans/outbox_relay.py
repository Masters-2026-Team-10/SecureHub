"""Compatibility entry point for the scan outbox relay."""

from backend.domains.scans.workers.outbox_relay import run


if __name__ == "__main__":
    run()
