import json
import os
import sys
import urllib.error
from pathlib import Path
from unittest.mock import patch

import pytest
from opentelemetry import trace

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "services" / "scanners"))
os.environ.setdefault("DATABASE_URL", "postgresql://unused:unused@localhost/unused")

import runtime  # noqa: E402  (scanner image module, imported from services/scanners)
import scanner_telemetry  # noqa: E402
from backend.shared.securehub import telemetry as backend_telemetry  # noqa: E402

JOB = {"jobId": "job-1", "scanId": "scan-1", "correlationId": "scan-corr-1"}


def _succeeded_scan(_snapshot, _cancel, _credential=None):
    return (
        {"outcome": "SUCCEEDED", "scanner": "semgrep", "parserVersion": "v1", "findings": []},
        {"scanner": "semgrep"},
    )


def _deliver(headers, posts, claim_error=None):
    def fake_post(url, payload, timeout=20, trace_headers=None, credential=None):
        posts.append((url.rsplit("/", 1)[-1], dict(trace_headers or {})))
        if url.endswith("/claim"):
            if claim_error:
                raise claim_error
            return {
                "attemptId": "a-1", "fencingToken": 1, "leaseSeconds": 60,
                "targetSnapshot": {}, "egressCredential": "signed-attempt-credential",
            }
        return {"active": True}

    with patch.object(runtime, "_post_json", side_effect=fake_post), patch.dict(os.environ, {"SCANNER_SAST_CLAIM_TOKEN": "t"}):
        return runtime._process_delivery(json.dumps(JOB).encode(), "SAST", _succeeded_scan, headers)


def test_scanner_job_continues_the_relay_trace_into_claim_and_result_calls(span_exporter):
    with backend_telemetry.producer_span("scanner.sast.v1", {"x-correlation-id": "req-9"}) as published:
        pass
    posts = []

    assert _deliver(published, posts) is True

    spans = {span.name: span for span in span_exporter.get_finished_spans()}
    producer = spans["publish scanner.sast.v1"]
    job = spans["process ScannerJobRequested SAST"]
    assert job.kind == trace.SpanKind.CONSUMER
    assert job.parent.span_id == producer.context.span_id
    assert job.attributes["securehub.outcome"] == "SUCCEEDED"
    assert [name for name, _ in posts] == ["claim", "result"]
    for _, sent in posts:
        assert sent["x-correlation-id"] == "req-9"
        assert sent["traceparent"].split("-")[1] == format(producer.context.trace_id, "032x")
        assert sent["traceparent"].split("-")[2] == format(job.context.span_id, "016x")


def test_scanner_falls_back_to_the_scan_correlation_id(span_exporter):
    posts = []
    _deliver({}, posts)
    assert posts[0][1]["x-correlation-id"] == "scan-corr-1"


def test_unsafe_correlation_header_is_replaced(span_exporter):
    posts = []
    _deliver({"x-correlation-id": "bad value\r\nX-Injected: 1"}, posts)
    assert "\n" not in posts[0][1]["x-correlation-id"]
    assert posts[0][1]["x-correlation-id"] != "bad value\r\nX-Injected: 1"


def test_job_metrics_use_bounded_attributes(span_exporter, metric_reader):
    _deliver({}, [], claim_error=urllib.error.HTTPError("u", 409, "busy", None, None))
    data = metric_reader.get_metrics_data()
    points = [
        (metric.name, dict(point.attributes))
        for resource in data.resource_metrics
        for scope in resource.scope_metrics
        for metric in scope.metrics
        if metric.name.startswith("securehub.scanner.")
        for point in metric.data.data_points
    ]
    assert ("securehub.scanner.job.duration", {"scan_type": "SAST", "outcome": "NOT_CLAIMED"}) in points
    for _, attributes in points:
        assert set(attributes) <= {"scan_type", "outcome"}


def test_scanner_claim_token_cannot_be_overridden_by_trace_headers():
    captured = {}

    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return b"{}"

    def fake_urlopen(request, timeout):
        captured.update(request.header_items())
        return Response()

    with patch.object(runtime.urllib.request, "urlopen", side_effect=fake_urlopen):
        runtime._post_json(
            "http://platform/x", {}, credential="real",
            trace_headers={"Authorization": "Bearer forged", "traceparent": "t"},
        )
    assert captured["Authorization"] == "Bearer real"
    assert captured["Traceparent"] == "t"


@pytest.mark.parametrize("value", ["", None, "x" * 97, "has space"])
def test_safe_correlation_id_rejects_unbounded_values(value):
    assert scanner_telemetry.safe_correlation_id(value) != value
