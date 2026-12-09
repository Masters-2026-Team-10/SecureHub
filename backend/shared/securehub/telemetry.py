"""OpenTelemetry setup, structured JSON logs, and message trace propagation.

Every SecureHub process calls ``configure_telemetry`` once at start-up. Logs are
always written to stdout as redacted JSON. Traces, metrics, and logs are also
exported over OTLP/HTTP only when ``OTEL_EXPORTER_OTLP_ENDPOINT`` is set and
``OTEL_SDK_DISABLED`` is not ``true``, so tests and machines without a collector
never try to export.
"""

from __future__ import annotations

import atexit
import json
import logging
import os
import re
import sys
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator, Mapping
from urllib.parse import urlsplit, urlunsplit

from opentelemetry import context, metrics, propagate, trace

from backend.shared.securehub.observability import correlation_id, request_correlation_id
from backend.shared.securehub.redaction import redact

CORRELATION_HEADER = "x-correlation-id"

# Structured fields a log call may pass through ``extra=``. Anything else is
# dropped from the stdout record so ad-hoc extras cannot leak payloads.
LOG_FIELDS = (
    "scan_id",
    "job_id",
    "attempt_id",
    "project_id",
    "worker_id",
    "request_id",
    "event_id",
    "event_type",
    "routing_key",
    "scan_type",
    "outcome",
    "count",
    "error_type",
)

# Telegram Bot API paths embed the bot token: /bot<token>/method.
_BOT_TOKEN_PATH = re.compile(r"/bot[^/]+")

_configured = False
_meter = metrics.get_meter("securehub")

# Metric attributes stay low-cardinality: never project, scan, job, or user IDs.
scan_transitions = _meter.create_counter(
    "securehub.scan.transitions",
    unit="{transition}",
    description="Scan lifecycle transitions by scan type and resulting status.",
)
scan_claims = _meter.create_counter(
    "securehub.scan.claims",
    unit="{claim}",
    description="Scanner job claim attempts by scan type and outcome.",
)
scan_recoveries = _meter.create_counter(
    "securehub.scan.recoveries",
    unit="{recovery}",
    description="Recovery actions taken by the scan reaper, by reason.",
)
outbox_publishes = _meter.create_counter(
    "securehub.outbox.publishes",
    unit="{event}",
    description="Outbox relay publish attempts by routing key and outcome.",
)
events_consumed = _meter.create_counter(
    "securehub.events.consumed",
    unit="{event}",
    description="Broker events handled by consumers, by event type and outcome.",
)
findings_ingested = _meter.create_counter(
    "securehub.findings.ingested",
    unit="{finding}",
    description="New findings persisted by the findings consumer, by outcome.",
)


def export_enabled() -> bool:
    """Return whether OTLP export is configured for this process."""

    disabled = os.getenv("OTEL_SDK_DISABLED", "false").strip().lower() == "true"
    return not disabled and bool(os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT", "").strip())


def deployment_environment() -> str:
    """Name the environment used to separate production and local telemetry."""

    return (
        os.getenv("OTEL_DEPLOYMENT_ENVIRONMENT", "").strip()
        or os.getenv("SECUREHUB_ENV", "local").strip().lower()
    )


class _ContextFilter(logging.Filter):
    """Attach correlation and trace identifiers, and redact the message."""

    def filter(self, record: logging.LogRecord) -> bool:
        record.correlation_id = correlation_id.get()
        span_context = trace.get_current_span().get_span_context()
        record.trace_id = format(span_context.trace_id, "032x") if span_context.is_valid else None
        record.span_id = format(span_context.span_id, "016x") if span_context.is_valid else None
        # Format once, then redact, so secret-bearing arguments never reach any handler.
        record.msg = redact(record.getMessage())
        record.args = None
        for field in LOG_FIELDS:
            value = getattr(record, field, None)
            if isinstance(value, str):
                setattr(record, field, redact(value))
        return True


class JsonFormatter(logging.Formatter):
    """Render one log record as a single JSON line."""

    def __init__(self, service_name: str) -> None:
        super().__init__()
        self._service_name = service_name

    def format(self, record: logging.LogRecord) -> str:
        entry: dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, timezone.utc).isoformat(),
            "level": record.levelname,
            "service": self._service_name,
            "logger": record.name,
            "message": record.getMessage(),
            "correlation_id": getattr(record, "correlation_id", "-"),
        }
        for field in ("trace_id", "span_id", *LOG_FIELDS):
            value = getattr(record, field, None)
            if value is not None:
                entry[field] = value
        if record.exc_info and record.exc_info[0] is not None:
            # Exception messages and stacks can carry request data; keep the type only.
            entry.setdefault("error_type", record.exc_info[0].__name__)
        return json.dumps(entry, default=str, separators=(",", ":"))


def configure_telemetry(service_name: str) -> None:
    """Configure logging and, when enabled, OTLP export for this process once."""

    global _configured
    if _configured:
        return
    _configured = True

    context_filter = _ContextFilter()
    stdout_handler = logging.StreamHandler(sys.stdout)
    stdout_handler.setFormatter(JsonFormatter(service_name))
    stdout_handler.addFilter(context_filter)
    root = logging.getLogger()
    root.handlers = [stdout_handler]
    root.setLevel(os.getenv("LOG_LEVEL", "INFO").upper())
    # Route uvicorn's own loggers through the redacting JSON handler.
    for name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        uvicorn_logger = logging.getLogger(name)
        uvicorn_logger.handlers = []
        uvicorn_logger.propagate = True
    # httpx logs every request URL at INFO, and Telegram URLs carry the bot token.
    for name in ("httpx", "httpcore"):
        logging.getLogger(name).setLevel(logging.WARNING)

    if export_enabled():
        _configure_export(service_name, root, context_filter)
        _prime_counters(service_name)
    # Register Langfuse's span processor on the global TracerProvider after it is
    # established above (or after deciding there is none) and before any span is
    # emitted, so LLM spans reach Langfuse while the OTLP exporter keeps feeding
    # Grafana. This stays a no-op when Langfuse credentials are not configured.
    _configure_langfuse()


# Label sets each process can emit. A counter series that first appears at 1
# is invisible to PromQL increase(), so the first scan failure (or success)
# would never show on a dashboard or alert. Starting each known series at 0
# when the process starts makes every later increment count.
_SCAN_STATUSES = ("QUEUED", "RUNNING", "PROCESSING_RESULTS", "RETRY_WAIT", "SUCCEEDED", "INCOMPLETE", "FAILED", "CANCELLED")
_PRIMED_SERIES: dict[str, list[tuple[Any, dict[str, str]]]] = {
    "platform": [
        *[(scan_transitions, {"status": status}) for status in _SCAN_STATUSES],
        *[(scan_claims, {"scan_type": scan_type, "outcome": "claimed"}) for scan_type in ("SAST", "DAST")],
    ],
    "scans-recovery": [
        *[(scan_transitions, {"status": status}) for status in ("QUEUED", "RETRY_WAIT", "FAILED", "CANCELLED")],
        *[(scan_recoveries, {"reason": reason}) for reason in (
            "LEASE_EXPIRED", "HARD_DEADLINE_EXCEEDED", "CANCEL_REQUESTED_TIMEOUT",
            "QUEUED_DEADLINE_EXCEEDED", "EVENT_REDRIVE", "DISPATCH_RETRY")],
    ],
    "scans-events": [
        *[(scan_transitions, {"status": status}) for status in ("SUCCEEDED", "INCOMPLETE")],
        *[(events_consumed, {"event_type": "FindingsIngested", "outcome": outcome}) for outcome in ("processed", "requeued")],
    ],
    "findings-consumer": [
        *[(findings_ingested, {"outcome": outcome}) for outcome in ("SUCCEEDED", "INCOMPLETE")],
        *[(events_consumed, {"event_type": "FindingsIngestRequested", "outcome": outcome}) for outcome in ("processed", "requeued")],
    ],
    "scans-outbox-relay": [
        (outbox_publishes, {"routing_key": routing_key, "outcome": outcome})
        for routing_key in ("scanner.sast.v1", "scanner.dast.v1", "events.findings-ingest.v1", "events.findings-ingested.v1")
        for outcome in ("published", "failed")
    ],
}


def _prime_counters(service_name: str) -> None:
    for counter, attributes in _PRIMED_SERIES.get(service_name, []):
        counter.add(0, attributes)


def _configure_export(service_name: str, root: logging.Logger, context_filter: logging.Filter) -> None:
    from opentelemetry._logs import set_logger_provider
    from opentelemetry.exporter.otlp.proto.http._log_exporter import OTLPLogExporter
    from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
    from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
    from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
    from opentelemetry.instrumentation.psycopg import PsycopgInstrumentor
    from opentelemetry.sdk._logs import LoggerProvider, LoggingHandler
    from opentelemetry.sdk._logs.export import BatchLogRecordProcessor
    from opentelemetry.sdk.metrics import MeterProvider
    from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
    from opentelemetry.sdk.resources import Resource
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import BatchSpanProcessor

    resource = Resource.create(
        {
            "service.name": service_name,
            "service.namespace": "securehub",
            "service.version": os.getenv("IMAGE_VERSION", "dev"),
            "deployment.environment": deployment_environment(),
        }
    )
    tracer_provider = TracerProvider(resource=resource)
    tracer_provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    trace.set_tracer_provider(tracer_provider)

    meter_provider = MeterProvider(
        resource=resource,
        metric_readers=[PeriodicExportingMetricReader(OTLPMetricExporter())],
    )
    metrics.set_meter_provider(meter_provider)

    logger_provider = LoggerProvider(resource=resource)
    logger_provider.add_log_record_processor(BatchLogRecordProcessor(OTLPLogExporter()))
    set_logger_provider(logger_provider)
    otlp_handler = LoggingHandler(logger_provider=logger_provider)
    otlp_handler.addFilter(context_filter)
    root.addHandler(otlp_handler)

    HTTPXClientInstrumentor().instrument(
        request_hook=_redact_client_url, async_request_hook=_redact_client_url_async
    )
    # Statement parameters can hold user data; spans keep the parameterized SQL only.
    PsycopgInstrumentor().instrument(enable_commenter=False)

    def shutdown() -> None:
        tracer_provider.shutdown()
        meter_provider.shutdown()
        logger_provider.shutdown()

    atexit.register(shutdown)


def _configure_langfuse() -> None:
    # Registered on the global TracerProvider set above, so Langfuse receives the
    # LLM-focused spans while the OTLP exporter continues feeding Grafana.
    from backend.shared.securehub.langfuse_tracing import configure_langfuse

    configure_langfuse()


def safe_url(url: Any) -> str:
    """Drop query, fragment, and user info, and mask Telegram bot tokens in the path."""

    parts = urlsplit(str(url))
    host = parts.hostname or ""
    netloc = f"{host}:{parts.port}" if parts.port else host
    return urlunsplit((parts.scheme, netloc, _BOT_TOKEN_PATH.sub("/bot[REDACTED]", parts.path), "", ""))


def _redact_client_url(span: trace.Span, request: Any) -> None:
    # The instrumentation records the full URL first; overwrite it before export.
    if span.is_recording():
        safe = safe_url(request.url)
        span.set_attribute("http.url", safe)
        span.set_attribute("url.full", safe)


async def _redact_client_url_async(span: trace.Span, request: Any) -> None:
    _redact_client_url(span, request)


def instrument_fastapi(application: Any) -> None:
    """Add server spans and HTTP metrics to a FastAPI app when export is enabled."""

    if not export_enabled():
        return
    from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor

    FastAPIInstrumentor.instrument_app(
        application,
        excluded_urls="/health,/ready",
        server_request_hook=_redact_server_url,
        # Per-message ASGI send/receive spans add volume without diagnostic value.
        exclude_spans=["send", "receive"],
    )


def _redact_server_url(span: trace.Span, scope: Mapping[str, Any]) -> None:
    # Query strings can carry OAuth codes or tokens; keep scheme, host, and path only.
    if span.is_recording():
        host = dict(scope.get("headers") or []).get(b"host", b"").decode("latin-1")
        span.set_attribute("http.url", safe_url(f"{scope.get('scheme', 'http')}://{host}{scope.get('path', '')}"))


def tracer() -> trace.Tracer:
    return trace.get_tracer("securehub")


def trace_headers() -> dict[str, str]:
    """Capture the current trace context and correlation ID for a queued message."""

    carrier: dict[str, str] = {}
    propagate.inject(carrier)
    current = correlation_id.get()
    if current != "-":
        carrier[CORRELATION_HEADER] = current
    return carrier


def message_headers(headers: Mapping[str, Any] | None) -> dict[str, str]:
    """Keep only string-valued propagation headers from a broker message."""

    if not headers:
        return {}
    return {str(key): value for key, value in headers.items() if isinstance(value, str)}


@contextmanager
def producer_span(destination: str, stored_headers: Mapping[str, Any] | None) -> Iterator[dict[str, str]]:
    """Open a PRODUCER span under the stored context and yield headers to publish."""

    carried = message_headers(stored_headers)
    with tracer().start_as_current_span(
        f"publish {destination}",
        context=propagate.extract(carried),
        kind=trace.SpanKind.PRODUCER,
        attributes={"messaging.system": "rabbitmq", "messaging.destination.name": destination},
    ) as span:
        if CORRELATION_HEADER in carried:
            span.set_attribute("securehub.correlation_id", carried[CORRELATION_HEADER])
        outgoing = dict(carried)
        propagate.inject(outgoing)
        yield outgoing


@contextmanager
def consumer_span(
    name: str,
    headers: Mapping[str, Any] | None,
    attributes: Mapping[str, str] | None = None,
) -> Iterator[trace.Span]:
    """Continue a producer's trace and correlation ID for one consumed message."""

    carried = message_headers(headers)
    context_token = context.attach(propagate.extract(carried))
    correlation_token = correlation_id.set(request_correlation_id(carried.get(CORRELATION_HEADER)))
    try:
        with tracer().start_as_current_span(
            name, kind=trace.SpanKind.CONSUMER, attributes=dict(attributes or {})
        ) as span:
            span.set_attribute("securehub.correlation_id", correlation_id.get())
            yield span
    finally:
        correlation_id.reset(correlation_token)
        context.detach(context_token)
