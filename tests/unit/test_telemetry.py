import json
import logging
import os
from unittest.mock import patch

import pytest
from fastapi import HTTPException
from opentelemetry import trace

os.environ.setdefault("DATABASE_URL", "postgresql://unused:unused@localhost/unused")
from backend.domains.scans import orchestration
from backend.shared.securehub import telemetry
from backend.shared.securehub.observability import correlation_id

# Per-entity identifiers must never become metric attributes (series cardinality).
FORBIDDEN_METRIC_ATTRIBUTES = {"project_id", "scan_id", "job_id", "attempt_id", "user_id", "worker_id"}


@pytest.fixture(autouse=True)
def providers(span_exporter, metric_reader):
    global _spans, _metric_reader
    _spans, _metric_reader = span_exporter, metric_reader
    yield


def _log_line(message, *args, **extra):
    record = logging.LogRecord("securehub.test", logging.WARNING, __file__, 1, message, args, None)
    for key, value in extra.items():
        setattr(record, key, value)
    assert telemetry._ContextFilter().filter(record)
    return json.loads(telemetry.JsonFormatter("platform").format(record))


def test_json_log_redacts_secrets_and_keeps_correlation_id():
    token = correlation_id.set("req-123")
    try:
        entry = _log_line("login failed for %s with api_key=%s", "user@example.com", "sk-live-secret")
    finally:
        correlation_id.reset(token)
    assert entry["service"] == "platform"
    assert entry["level"] == "WARNING"
    assert entry["correlation_id"] == "req-123"
    assert "sk-live-secret" not in entry["message"]
    assert "user@example.com" not in entry["message"]


def test_json_log_drops_fields_outside_the_allow_list():
    entry = _log_line("scan finished", scan_id="s-1", evidence={"code": "private source"})
    assert entry["scan_id"] == "s-1"
    assert "evidence" not in entry


def test_json_log_includes_allow_listed_error_details():
    entry = _log_line(
        "findings consumer reconnecting",
        error_type="RuntimeError",
        error_message="RABBITMQ_URL is required",
        traceback="Traceback (most recent call last):\n  File \"<string>\", line 1, in <module>\nRuntimeError: RABBITMQ_URL is required",
    )
    assert entry["error_type"] == "RuntimeError"
    assert entry["error_message"] == "RABBITMQ_URL is required"
    assert "RuntimeError" in entry["traceback"]


def test_json_log_includes_trace_ids_inside_a_span():
    with telemetry.tracer().start_as_current_span("work") as span:
        entry = _log_line("inside span")
    assert entry["trace_id"] == format(span.get_span_context().trace_id, "032x")


def test_export_requires_an_endpoint_and_respects_the_kill_switch():
    with patch.dict(os.environ, {"OTEL_EXPORTER_OTLP_ENDPOINT": "", "OTEL_SDK_DISABLED": "false"}):
        assert not telemetry.export_enabled()
    with patch.dict(os.environ, {"OTEL_EXPORTER_OTLP_ENDPOINT": "http://collector:4318", "OTEL_SDK_DISABLED": "true"}):
        assert not telemetry.export_enabled()
    with patch.dict(os.environ, {"OTEL_EXPORTER_OTLP_ENDPOINT": "http://collector:4318", "OTEL_SDK_DISABLED": "false"}):
        assert telemetry.export_enabled()


def test_outbox_headers_carry_trace_and_correlation_to_the_consumer():
    token = correlation_id.set("req-abc")
    try:
        with telemetry.tracer().start_as_current_span("POST /api/v1/scans") as request_span:
            stored = telemetry.trace_headers()
    finally:
        correlation_id.reset(token)
    assert stored["x-correlation-id"] == "req-abc"
    assert "traceparent" in stored

    # Relay runs later, outside the request.
    with telemetry.producer_span("scanner.sast.v1", stored) as published_headers:
        pass
    with telemetry.consumer_span("process ScannerJobRequested", published_headers):
        assert correlation_id.get() == "req-abc"
    assert correlation_id.get() == "-"

    spans = {span.name: span for span in _spans.get_finished_spans()}
    trace_id = request_span.get_span_context().trace_id
    producer = spans["publish scanner.sast.v1"]
    consumer = spans["process ScannerJobRequested"]
    assert producer.context.trace_id == trace_id
    assert consumer.context.trace_id == trace_id
    assert consumer.parent.span_id == producer.context.span_id
    assert consumer.kind == trace.SpanKind.CONSUMER
    assert consumer.attributes["securehub.correlation_id"] == "req-abc"


def test_consumer_replaces_an_unsafe_correlation_header():
    with telemetry.consumer_span("process", {"x-correlation-id": "bad value\nInjected: 1"}):
        assert "\n" not in correlation_id.get()
        assert correlation_id.get() != "bad value\nInjected: 1"


def test_consumer_ignores_non_string_broker_headers():
    assert telemetry.message_headers({"traceparent": b"bytes", "x-death": [{}], "x-correlation-id": "ok"}) == {
        "x-correlation-id": "ok"
    }


def _points(metric_name):
    data = _metric_reader.get_metrics_data()
    return [
        point
        for resource in data.resource_metrics
        for scope in resource.scope_metrics
        for metric in scope.metrics
        if metric.name == metric_name
        for point in metric.data.data_points
    ]


def test_claim_metrics_use_bounded_attributes():
    claim = {"jobId": "j", "scanId": "s"}
    with patch.object(orchestration, "_claim_job", return_value=claim):
        assert orchestration.claim_job("job-1", "worker-1", "SAST") == claim
    with patch.object(orchestration, "_claim_job", side_effect=HTTPException(409, "busy")):
        with pytest.raises(HTTPException):
            orchestration.claim_job("job-2", "worker-1", "not-a-scanner")

    outcomes = {(p.attributes["scan_type"], p.attributes["outcome"]) for p in _points("securehub.scan.claims")}
    assert ("SAST", "claimed") in outcomes
    assert ("OTHER", "rejected_409") in outcomes
    for name in ("securehub.scan.claims", "securehub.scan.transitions"):
        for point in _points(name):
            assert not FORBIDDEN_METRIC_ATTRIBUTES & set(point.attributes)


def test_safe_url_drops_query_user_info_and_bot_token():
    assert telemetry.safe_url("https://u:p@api.telegram.org/bot123:SECRET/getUpdates?offset=5#x") == (
        "https://api.telegram.org/bot[REDACTED]/getUpdates"
    )
    assert telemetry.safe_url("http://platform:8000/api/v1/scans?token=abc") == "http://platform:8000/api/v1/scans"


def test_server_spans_record_the_url_without_its_query_string():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    application = FastAPI()

    @application.get("/callback/{provider}")
    def callback(provider: str) -> dict[str, str]:
        return {"provider": provider}

    with patch.object(telemetry, "export_enabled", return_value=True):
        telemetry.instrument_fastapi(application)
    TestClient(application).get("/callback/cognito?code=one-time-secret")

    server = [span for span in _spans.get_finished_spans() if span.kind == trace.SpanKind.SERVER]
    assert len(server) == 1
    assert all("one-time-secret" not in str(value) for value in server[0].attributes.values())
    assert server[0].attributes["http.url"] == "http://testserver/callback/cognito"


def test_known_counter_series_start_at_zero_for_each_process(metric_reader):
    telemetry._prime_counters("scans-recovery")
    statuses = {p.attributes.get("status") for p in _points("securehub.scan.transitions")}
    reasons = {p.attributes.get("reason") for p in _points("securehub.scan.recoveries")}
    assert {"FAILED", "RETRY_WAIT"} <= statuses
    assert "LEASE_EXPIRED" in reasons
    for name in ("securehub.scan.transitions", "securehub.scan.recoveries"):
        for point in _points(name):
            assert not FORBIDDEN_METRIC_ATTRIBUTES & set(point.attributes)
