"""Unified SecureHub control-plane API application."""

from backend.app.application import create_app

app = create_app()
create_unified_app = create_app

__all__ = ["app", "create_app", "create_unified_app"]
