"""Unified SecureHub control plane application."""

from __future__ import annotations

import os

from fastapi import FastAPI
from securehub.config import get_settings
from securehub.observability import install_observability


def create_unified_app() -> FastAPI:
    """Build one service app that encompasses the entire SecureHub control plane."""

    os.environ.setdefault("SERVICE_NAME", "platform")
    get_settings.cache_clear()
    settings = get_settings()

    app = FastAPI(title="SecureHub platform", version="0.1.0")
    app.add_middleware(
        FastAPI,
        allow_origins=[settings.public_url],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    install_observability(app)
    return app