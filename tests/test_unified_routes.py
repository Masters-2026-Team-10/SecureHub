"""Test that the unified service registers all domain routes."""

import pytest

from backend.main import create_unified_app


def test_unified_service_has_all_routes():
    app = create_unified_app()
    routes = [route.path for route in app.routes if hasattr(route, "path")]
    # Authentication routes
    assert any("/auth/" in r for r in routes), "Missing auth routes"
    # Projects routes
    assert any("/projects/" in r for r in routes), "Missing projects routes"
    # Scans routes
    assert any("/scans/" in r for r in routes), "Missing scans routes"
    # Findings routes
    assert any("/findings/" in r for r in routes), "Missing findings routes"
    # AI analysis routes
    assert any("/ai-" in r for r in routes), "Missing AI analysis routes"
    # Notifications routes
    assert any("/notifications/" in r for r in routes), "Missing notifications routes"
    # Telegram routes
    assert any("/telegram/" in r for r in routes), "Missing telegram routes"