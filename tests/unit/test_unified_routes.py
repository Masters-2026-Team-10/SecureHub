"""Test that the unified service registers all domain routes."""

from collections import namedtuple
from unittest.mock import patch

from backend.main import create_unified_app
from backend.domains.projects import routes as project_routes


def get_all_routes(app):
    routes = []
    for route in app.routes:
        path = getattr(route, "path", None)
        if path:
            routes.append(path)
        # Recursively walk nested routes
        for attr in ("routes", "router", "original_router"):
            nested = getattr(route, attr, None)
            if nested is not None:
                try:
                    routes.extend(get_all_routes(nested))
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


class _DashboardCursor:
    def __init__(self, results):
        self.results = list(results)
        self.statements = []
        self._next = None

    def execute(self, query, params=()):
        self.statements.append((query, params))
        self._next = self.results.pop(0) if self.results else None
        return self

    def fetchone(self):
        return self._next

    def fetchall(self):
        return self._next or []


class _Connection:
    def __init__(self, cursor):
        self.cursor = cursor

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, query, params=()):
        return self.cursor.execute(query, params)


def test_dashboard_reads_named_and_aliased_columns():
    pair = namedtuple("Pair", "key count")
    cursor = _DashboardCursor(
        [
            namedtuple("Row", "scan_count")(5),
            [pair("QUEUED", 2), pair("SUCCEEDED", 3)],
            namedtuple("Row", "failed_count")(1),
            [namedtuple("Sev", "severity count")("HIGH", 4)],
        ]
    )
    connection = _Connection(cursor)
    with patch.object(project_routes, "membership", return_value=(("user",), "OWNER")):
        with patch.object(project_routes, "db", return_value=connection):
            result = project_routes.dashboard("project-id", x_demo_user="credential")

    assert result["role"] == "OWNER"
    assert result["scanCount"] == 5
    assert result["failedScansLast30Days"] == 1
    assert result["activeScanCount"] == 2
    assert result["scanStatusCounts"] == {"QUEUED": 2, "SUCCEEDED": 3}
    assert result["severityCounts"] == {"HIGH": 4}
    assert "as scan_count" in cursor.statements[0][0]
    assert "as failed_count" in cursor.statements[2][0]
