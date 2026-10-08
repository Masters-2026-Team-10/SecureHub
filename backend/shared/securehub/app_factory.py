"""Application composition for independently deployed SecureHub services."""

from __future__ import annotations

import os
from collections.abc import Callable
from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .database import connect
from .observability import install_observability
from .service_registry import SERVICE_MODULES


RouteRegistrar = Callable[[FastAPI], None]


def _add_platform_routes(app: FastAPI, service: str) -> None:
    """Register routes shared by every domain service process."""

    @app.get("/health", response_model=None)
    def health() -> dict[str, str]:
        return {
            "status": "ok",
            "service": service,
            "time": datetime.now(timezone.utc).isoformat(),
        }

    @app.get("/ready", response_model=None)
    def ready() -> dict[str, bool]:
        with connect() as connection:
            connection.execute("select 1")
        return {"ready": True}

    @app.get("/api/v1/openapi-status", response_model=None)
    def status() -> dict[str, object]:
        settings = get_settings()
        return {
            "service": service,
            "contract": "v1",
            "demoAuth": settings.demo_auth_enabled,
            "scanProvider": settings.scan_provider,
        }


def create_service_app(
    service: str,
    register_routes: RouteRegistrar,
) -> FastAPI:
    """Build one service app and register only its supplied domain routes."""

    normalized = service.strip().lower()
    if normalized not in SERVICE_MODULES:
        raise ValueError(f"unknown SecureHub service: {service!r}")
    if not callable(register_routes):
        raise TypeError("register_routes must be callable")

    os.environ["SERVICE_NAME"] = normalized
    get_settings.cache_clear()
    settings = get_settings()
    app = FastAPI(title=f"SecureHub {normalized}", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.public_url],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    install_observability(app)
    _add_platform_routes(app, normalized)
    register_routes(app)
    return app
