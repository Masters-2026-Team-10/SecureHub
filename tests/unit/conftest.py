"""Shared in-memory OpenTelemetry providers for telemetry tests.

Global tracer and meter providers can be set only once per process, so every
test module that inspects spans or metrics uses these session fixtures.
"""

import pytest
from opentelemetry import metrics, trace
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import InMemoryMetricReader
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

_SPANS = InMemorySpanExporter()
_METRIC_READER = InMemoryMetricReader()
_installed = False


def _install_providers() -> None:
    global _installed
    if _installed:
        return
    tracer_provider = TracerProvider()
    tracer_provider.add_span_processor(SimpleSpanProcessor(_SPANS))
    trace.set_tracer_provider(tracer_provider)
    metrics.set_meter_provider(MeterProvider(metric_readers=[_METRIC_READER]))
    _installed = True


@pytest.fixture
def span_exporter() -> InMemorySpanExporter:
    _install_providers()
    _SPANS.clear()
    return _SPANS


@pytest.fixture
def metric_reader() -> InMemoryMetricReader:
    _install_providers()
    return _METRIC_READER
