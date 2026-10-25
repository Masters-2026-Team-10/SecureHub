"""Unified SecureHub control-plane API application."""

from __future__ import annotations

import importlib.util
import os
import sys
from pathlib import Path
from types import ModuleType

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

BACKEND_ROOT = Path(__file__).resolve().parent
SHARED_ROOT = BACKEND_ROOT / "shared"
SERVICE_ROOT = BACKEND_ROOT / "services"

for import_root in (str(SHARED_ROOT), *(str(path) for path in SERVICE_ROOT.iterdir() if path.is_dir())):
    if import_root not in sys.path:
        sys.path.insert(0, import_root)

os.environ.setdefault("SERVICE_NAME", "platform")

DOMAIN_DIRECTORIES = {
    "authentication": "authentication",
    "projects": "projects",
    "scans": "scans",
    "findings": "findings",
    "ai_analysis": "ai-analysis",
    "notifications": "notifications",
    "telegram": "telegram",
}


def _load_route_module(name: str, directory: str) -> ModuleType:
    route_file = SERVICE_ROOT / directory / "routes.py"
    spec = importlib.util.spec_from_file_location(name, route_file)
    if spec is None or spec.loader is None:
        raise ImportError(f"cannot load route module for {directory}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def create_unified_app() -> FastAPI:
    """Build the control-plane API with all domain-owned routes."""

    from securehub.config import get_settings
    from securehub.observability import install_observability

    os.environ["SERVICE_NAME"] = "platform"
    get_settings.cache_clear()
    settings = get_settings()
    app = FastAPI(title="SecureHub platform", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.public_url],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(SessionIdentityMiddleware)
    install_observability(app)

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "platform"}

    @app.get("/ready")
    def ready() -> dict[str, bool]:
        from securehub.database import connect

        with connect() as connection:
            connection.execute("select 1")
        return {"ready": True}

    @app.get("/api/v1/openapi-status")
    def status() -> dict[str, object]:
        return {
            "service": "platform",
            "contract": "v1",
            "demoAuth": settings.demo_auth_enabled,
            "scanProvider": settings.scan_provider,
        }

    for name, directory in DOMAIN_DIRECTORIES.items():
        module = _load_route_module(f"securehub_{name}_routes", directory)
        module.register_routes(app)
    return app


class SessionIdentityMiddleware:
    """Forward browser session credentials to existing domain route headers."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["path"].startswith("/api/"):
            headers = list(scope.get("headers", []))
            header_names = {key.lower() for key, _ in headers}
            if b"x-demo-user" not in header_names:
                cookies = next((value for key, value in headers if key.lower() == b"cookie"), b"")
                cookie_values = {}
                for item in cookies.decode("latin-1").split(";"):
                    key, separator, value = item.strip().partition("=")
                    if separator:
                        cookie_values[key] = value
                credential = cookie_values.get("securehub_session")
                if not credential:
                    authorization = next(
                        (value.decode("latin-1") for key, value in headers if key.lower() == b"authorization"),
                        "",
                    )
                    if authorization.lower().startswith("bearer "):
                        credential = authorization[7:].strip()
                if credential:
                    headers.append((b"x-demo-user", credential.encode("latin-1")))
                    scope = {**scope, "headers": headers}
        await self.app(scope, receive, send)


app = create_unified_app()
