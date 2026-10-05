"""Application composition helpers for domain service entrypoints."""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

from .routing import route_is_owned


def routes_for_service(routes: Iterable[Any], service: str) -> list[Any]:
    """Return a new route list containing only routes owned by ``service``."""

    return [route for route in routes if route_is_owned(getattr(route, "path", ""), service)]


def register_owned_routes(app: Any, service: str) -> Any:
    """Keep only routes owned by ``service`` on an already-built app.

    This is the compatibility bridge used while the route handlers move into
    service packages. It is intentionally centralized so gateway and domain
    services cannot drift in their route ownership rules.
    """

    app.router.routes = routes_for_service(app.router.routes, service)
    return app
