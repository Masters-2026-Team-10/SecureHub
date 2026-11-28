"""OpenTelemetry setup and trace propagation for scanner-only images.

Scanner images cannot import the backend package, so this mirrors the small
part of ``backend/shared/securehub/telemetry.py`` that workers need: JSON logs,
optional OTLP export, a CONSUMER span per job, and outgoing trace headers.
Export runs only when ``OTEL_EXPORTER_OTLP_ENDPOINT`` is set and
``OTEL_SDK_DISABLED`` is not ``true``.
"""

from __future__ import annotations

import atexit
import json
import logging
import os
import re
import sys
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator, Mapping

from opentelemetry import metrics, propagate, trace

CORRELATION_HEADER = "x-correlation-id"
_SAFE_ID = re.compile(r"^[A-Za-z0-9._:-]{1,96}$")
# Structured fields a log call may pass through ``extra=``; anything else is dropped.
LOG_FIELDS = ("job_id", "scan_id", "scan_type", "outcome", "routing_key", "error_type", "correlation_id")

_configured = False
_meter = metrics.get_meter("securehub.scanner")
job_duration = _meter.create_histogram(
    "securehub.scanner.job.duration",
    unit="s",
    description="Scanner job wall time from delivery to result submission, by scan type and outcome.",
)
jobs_in_flight = _meter.create_up_down_counter(
    "securehub.scanner.jobs.in_flight",
    unit="{job}",
    description="Scanner jobs currently being processed, by scan type.",
)


def export_enabled() -> bool:
    disabled = os.getenv("OTEL_SDK_DISABLED", "false").strip().lower() == "true"
    return not disabled and bool(os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT", "").strip())


def safe_correlation_id(value: Any) -> str:
    """Accept a bounded identifier from a message or create a fresh one."""

    return value if isinstance(value, str) and _SAFE_ID.fullmatch(value) else str(uuid.uuid4())


class JsonFormatter(logging.Formatter):
    def __init__(self, service_name: str) -> None:
        super().__init__()
        self._service_name = service_name

    def format(self, record: logging.LogRecord) -> str:
        span_context = trace.get_current_span().get_span_context()
        entry: dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, timezone.utc).isoformat(),
            "level": record.levelname,
            "service": self._service_name,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if span_context.is_valid:
            entry["trace_id"] = format(span_context.trace_id, "032x")
            entry["span_id"] = format(span_context.span_id, "016x")
        for field in LOG_FIELDS:
            value = getattr(record, field, None)
            if value is not None:
                entry[field] = value
        if record.exc_info and record.exc_info[0] is not None:
            # Exception text can carry repository or target details; keep the type only.
            entry.setdefault("error_type", record.exc_info[0].__name__)
        return json.dumps(entry, default=str, separators=(",", ":"))


def configure_telemetry(service_name: str) -> None:
    """Configure JSON logging and, when enabled, OTLP export once per process."""

    global _configured
    if _configured:
        return
    _configured = True

    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter(service_name))
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(os.getenv("LOG_LEVEL", "INFO").upper())
    for name in ("pika", "urllib3"):
        logging.getLogger(name).setLevel(logging.WARNING)

    if not export_enabled():
        return

    from opentelemetry._logs import set_logger_provider
    from opentelemetry.exporter.otlp.proto.http._log_exporter import OTLPLogExporter
    from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
    from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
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
            "deployment.environment": os.getenv("OTEL_DEPLOYMENT_ENVIRONMENT", "").strip()
            or os.getenv("SECUREHUB_ENV", "local").strip().lower(),
        }
    )
    tracer_provider = TracerProvider(resource=resource)
    tracer_provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    trace.set_tracer_provider(tracer_provider)
    meter_provider = MeterProvider(
        resource=resource, metric_readers=[PeriodicExportingMetricReader(OTLPMetricExporter())]
    )
    metrics.set_meter_provider(meter_provider)
    logger_provider = LoggerProvider(resource=resource)
    logger_provider.add_log_record_processor(BatchLogRecordProcessor(OTLPLogExporter()))
    set_logger_provider(logger_provider)
    root.addHandler(LoggingHandler(logger_provider=logger_provider))

    def shutdown() -> None:
        tracer_provider.shutdown()
        meter_provider.shutdown()
        logger_provider.shutdown()

    atexit.register(shutdown)


def _string_headers(headers: Mapping[str, Any] | None) -> dict[str, str]:
    if not headers:
        return {}
    return {str(key): value for key, value in headers.items() if isinstance(value, str)}


@contextmanager
def job_span(
    scanner_type: str, headers: Mapping[str, Any] | None, event: Mapping[str, Any]
) -> Iterator[tuple[trace.Span, dict[str, str]]]:
    """Continue the relay's trace for one job and yield headers for outgoing calls.

    The yielded headers carry ``traceparent`` for this job span and the
    correlation ID, so claim, heartbeat, and result requests join the trace
    even when they are sent from another thread.
    """

    carried = _string_headers(headers)
    correlation = safe_correlation_id(carried.get(CORRELATION_HEADER) or event.get("correlationId"))
    tracer = trace.get_tracer("securehub.scanner")
    with tracer.start_as_current_span(
        f"process ScannerJobRequested {scanner_type}",
        context=propagate.extract(carried),
        kind=trace.SpanKind.CONSUMER,
        attributes={
            "messaging.system": "rabbitmq",
            "securehub.scan_type": scanner_type,
            "securehub.job_id": str(event.get("jobId", "")),
            "securehub.scan_id": str(event.get("scanId", "")),
            "securehub.correlation_id": correlation,
        },
    ) as span:
        outgoing = {CORRELATION_HEADER: correlation}
        propagate.inject(outgoing)
        yield span, outgoing
