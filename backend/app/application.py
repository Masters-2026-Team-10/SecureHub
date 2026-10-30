"""Unified SecureHub control-plane API application composition."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.middleware import SessionIdentityMiddleware


DOMAINS = [
    "authentication",
    "projects",
    "scans",
    "findings",
    "ai_analysis",
    "notifications",
    "telegram",
]


def create_app() -> FastAPI:
    """Build the control-plane API with all domain-owned routes."""
    from backend.shared.securehub.config import get_settings
    from backend.shared.securehub.observability import install_observability

    if os.environ.get("SERVICE_NAME") != "platform":
        os.environ["SERVICE_NAME"] = "platform"
        get_settings.cache_clear()
    settings = get_settings()

    startup_hooks = []
    shutdown_hooks = []

    for domain in DOMAINS:
        domain_module = __import__(f"backend.domains.{domain}.routes", fromlist=["register_routes"])
        if hasattr(domain_module, "register_routes"):
            try:
                domain_module.register_routes.__globals__.setdefault("_app_lifecycle_hooks", {})
                # We'll collect hooks differently - for now just call register_routes
            except Exception:
                pass

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        # Run startup hooks
        from backend.domains.authentication.auth_service import initialize_local_passwords
        initialize_local_passwords()
        from backend.domains.scans.scans_service import start_scans_runtime
        start_scans_runtime()
        from backend.domains.telegram.telegram_service import start_telegram_runtime
        start_telegram_runtime()
        try:
            yield
        finally:
            from backend.domains.scans.scans_service import stop_scans_runtime
            stop_scans_runtime()
            from backend.domains.telegram.telegram_service import stop_telegram_runtime
            stop_telegram_runtime()

    app = FastAPI(title="SecureHub platform", version="0.1.0", lifespan=lifespan)
    app.add_middleware(SessionIdentityMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.public_url],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    install_observability(app)

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "platform"}

    @app.get("/ready")
    def ready() -> dict[str, bool]:
        from backend.shared.securehub.database import connect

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

    for domain in DOMAINS:
        domain_module = __import__(f"backend.domains.{domain}.routes", fromlist=["register_routes"])
        domain_module.register_routes(app)
    return app


# Backward compatibility
create_unified_app = create_app
