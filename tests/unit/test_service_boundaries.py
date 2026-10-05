import os
import sys
from pathlib import Path

from fastapi.routing import APIRoute

ROOT = Path(__file__).resolve().parents[2]
SHARED = ROOT / "backend" / "shared"
sys.path.insert(0, str(SHARED))


def _service_paths(service: str) -> set[str]:
    os.environ["DATABASE_URL"] = "postgresql://unused:unused@localhost/unused"
    from securehub.app_factory import create_service_app

    app = create_service_app(service)
    return {
        route.path
        for route in app.routes
        if isinstance(route, APIRoute)
    }


def test_service_factory_exposes_only_owned_api_routes():
    expected = {
        "authentication": "/api/v1/auth/login",
        "projects": "/api/v1/projects",
        "scans": "/api/v1/projects/{project}/scans",
        "findings": "/api/v1/projects/{project}/findings",
        "ai-analysis": "/api/v1/projects/{project}/ai/chat",
        "notifications": "/api/v1/projects/{project}/notifications",
        "telegram": "/api/v1/telegram/webhook",
    }

    for service, owned_path in expected.items():
        paths = _service_paths(service)
        assert owned_path in paths
        from securehub.routing import owner

        assert all(
            not path.startswith("/api/") or owner(path) == service
            for path in paths
        )


def test_service_entrypoints_use_factory_instead_of_legacy_import():
    service_dirs = (
        "authentication",
        "projects",
        "scans",
        "findings",
        "ai-analysis",
        "notifications",
        "telegram",
    )
    for service in service_dirs:
        source = (ROOT / "backend" / "services" / service / "main.py").read_text()
        assert "create_service_app" in source
        assert "from securehub_app import app" not in source
