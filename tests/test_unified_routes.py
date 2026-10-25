"""Test that the unified service registers all domain routes."""

import pytest

from backend.main import create_unified_app


def get_all_routes(app):
    routes = []
    for route in app.routes:
        if hasattr(route, "path"):
            routes.append(route.path)
        # Check for routes attribute (APIRouter, Mount, etc.)
        if hasattr(route, 'routes'):
            try:
                sub_routes = get_all_routes(route)
                routes.extend(sub_routes)
            except Exception:
                pass
        # Check for router attribute
        if hasattr(route, 'router'):
            try:
                routes.extend(get_all_routes(route.router))
            except Exception:
                pass
        # Check for _IncludedRouter
        if type(route).__name__ == '_IncludedRouter' and hasattr(route, 'original_router'):
            try:
                routes.extend(get_all_routes(route.original_router))
            except Exception:
                pass
    return routes


def test_unified_service_has_all_routes():
    app = create_unified_app()
    routes = get_all_routes(app)
    # Authentication routes
    assert any("/auth/" in r for r in routes), f"Missing auth routes. Found: {routes}"
    # Projects routes
    assert any("/projects/" in r for r in routes), f"Missing projects routes. Found: {routes}"
    # Scans routes
    assert any("/scans/" in r for r in routes), f"Missing scans routes. Found: {routes}"
    # Findings routes
    assert any("/findings/" in r for r in routes), f"Missing findings routes. Found: {routes}"
    # AI analysis routes
    assert any("/ai-" in r for r in routes) or any("/ai/" in r for r in routes), f"Missing AI analysis routes. Found: {routes}"
    # Notifications routes
    assert any("/notifications/" in r for r in routes), f"Missing notifications routes. Found: {routes}"
    # Telegram routes
    assert any("/telegram/" in r for r in routes), f"Missing telegram routes. Found: {routes}"
    # Health/ready/openapi-status
    assert "/health" in routes
    assert "/ready" in routes
    assert "/api/v1/openapi-status" in routes
