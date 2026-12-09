"""Langfuse tracing helpers for the AI (LLM) domain.

Langfuse's Python SDK v5 is OpenTelemetry-based. When configured it registers a
span processor on the *global* ``TracerProvider`` that
``backend.shared.securehub.telemetry`` installs, so the same LLM spans reach both
Grafana (via the existing OTLP exporter) and Langfuse. Langfuse's default export
filter keeps only Langfuse/gen_ai spans, so SecureHub's HTTP and database spans
never appear in (or cost) the Langfuse project.

Tracing is strictly opt-in: without ``LANGFUSE_PUBLIC_KEY``/``LANGFUSE_SECRET_KEY``/
``LANGFUSE_BASE_URL`` (or with ``LANGFUSE_TRACING_ENABLED=false``) every helper here
is a no-op. Nothing in this module may raise into the AI request path, so SDK
errors are caught and tracing is silently disabled instead.
"""

from __future__ import annotations

import os
from contextlib import contextmanager
from typing import Any, Iterator

_configured = False
_client: Any = None


class _NullObservation:
    """Observation stand-in used when Langfuse is disabled; absorbs ``update``."""

    def update(self, **kwargs: Any) -> "_NullObservation":
        return self


def _environment() -> str:
    """Name the deployment environment so test traces stay out of prod views."""

    return (
        os.getenv("OTEL_DEPLOYMENT_ENVIRONMENT", "").strip()
        or os.getenv("SECUREHUB_ENV", "local").strip().lower()
    )


def _enabled_from_env() -> bool:
    flag = os.getenv("LANGFUSE_TRACING_ENABLED", "").strip().lower()
    if flag in ("0", "false", "no", "off"):
        return False
    return all(
        os.getenv(name, "").strip()
        for name in ("LANGFUSE_PUBLIC_KEY", "LANGFUSE_SECRET_KEY", "LANGFUSE_BASE_URL")
    )


def _get_client() -> Any:
    """Return the Langfuse client, initializing once; ``None`` when disabled/failed."""

    global _configured, _client
    if _configured:
        return _client
    _configured = True
    if not _enabled_from_env():
        return None
    try:
        from langfuse import get_client

        _client = get_client()
    except Exception:
        # Tracing must never break the AI request path.
        _client = None
    return _client


def is_enabled() -> bool:
    """Return whether Langfuse tracing is configured for this process."""

    return _enabled_from_env()


def configure_langfuse() -> None:
    """Initialize the Langfuse client once, attaching its span processor to the
    global TracerProvider. Call this at start-up, after OpenTelemetry has set the
    global provider and before the process serves traffic, so the processor is
    registered before any span is emitted. Safe and idempotent when disabled."""

    _get_client()


def reset() -> None:
    """Drop the cached client so tests can re-evaluate the environment."""

    global _configured, _client
    _configured = False
    _client = None


@contextmanager
def observation(
    name: str,
    *,
    kind: str = "span",
    input: Any = None,
    model: str | None = None,
    model_parameters: dict[str, Any] | None = None,
    metadata: dict[str, Any] | None = None,
) -> Iterator[Any]:
    """Open a Langfuse observation and yield it for ``.update()``; no-op if disabled."""

    client = _get_client()
    if client is None:
        yield _NullObservation()
        return
    with client.start_as_current_observation(
        name=name,
        as_type=kind,
        input=input,
        model=model,
        model_parameters=model_parameters,
        metadata=metadata,
    ) as obs:
        yield obs


@contextmanager
def span(name: str, *, input: Any = None, metadata: dict[str, Any] | None = None) -> Iterator[Any]:
    """Open a Langfuse ``span`` observation for a pipeline step."""

    with observation(name, kind="span", input=input, metadata=metadata) as obs:
        yield obs


@contextmanager
def generation(
    name: str,
    *,
    model: str | None = None,
    input: Any = None,
    model_parameters: dict[str, Any] | None = None,
    metadata: dict[str, Any] | None = None,
) -> Iterator[Any]:
    """Open a Langfuse ``generation`` observation for one LLM call.

    A ``generation`` carries model, token usage, and cost, which is what enables
    Langfuse's cost tracking and per-model analytics. Call ``.update()`` with
    ``output``, ``usage_details``, and ``cost_details`` once the call returns.
    """

    with observation(
        name,
        kind="generation",
        input=input,
        model=model,
        model_parameters=model_parameters,
        metadata=metadata,
    ) as obs:
        yield obs


@contextmanager
def attributes(
    *,
    user_id: str | None = None,
    session_id: str | None = None,
    metadata: dict[str, Any] | None = None,
    version: str | None = None,
    tags: list[str] | None = None,
    trace_name: str | None = None,
) -> Iterator[None]:
    """Propagate trace-level attributes (user, session, tags, ...) to child observations."""

    if _get_client() is None:
        yield
        return
    from langfuse import propagate_attributes

    with propagate_attributes(
        user_id=user_id,
        session_id=session_id,
        metadata=metadata,
        version=version,
        tags=tags,
        trace_name=trace_name,
        environment=_environment(),
    ):
        yield