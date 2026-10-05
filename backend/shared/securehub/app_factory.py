"""Service application factory.

The factory is the only supported composition entrypoint for domain services.
The legacy application remains available while route modules are migrated in
vertical slices, but service processes no longer need to know how it is built.
"""

from __future__ import annotations

import importlib
import os

from .application import register_owned_routes
from .config import get_settings
from .service_registry import SERVICE_MODULES


def create_service_app(service: str):
    """Build the FastAPI application for one named backend service.

    ``securehub_app`` is deliberately imported lazily. This keeps shared
    routing/configuration modules importable by the gateway and test tooling
    without eagerly opening database/provider dependencies.
    """

    normalized = service.strip().lower()
    if normalized not in SERVICE_MODULES:
        raise ValueError(f"unknown SecureHub service: {service!r}")
    os.environ["SERVICE_NAME"] = normalized
    get_settings.cache_clear()
    legacy = importlib.import_module("securehub.legacy_app")
    importlib.reload(legacy)
    module = importlib.import_module("securehub_app")
    # A process normally builds one service app. Reloading makes the factory
    # deterministic for contract tests that build several service apps in one
    # interpreter and prevents route filtering from leaking between them.
    module = importlib.reload(module)
    return register_owned_routes(module.app, normalized)
