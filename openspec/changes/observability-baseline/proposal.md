# Proposal

## Why

SecureHub has no observability beyond `/health`, `/ready`, and container logs (issue #67, work item WI-6 in `architecture-gap-work-items`). The only signal is a correlation-ID middleware whose value nothing reads, and worker output is unstructured `print` text. An operator cannot answer "what happened to scan `12345`?" as required by the `observability` spec.

## What Changes

- Every backend process (platform API, outbox relay, scan recovery, scan-event consumer, findings consumer) configures OpenTelemetry once at start-up and writes redacted JSON logs to stdout.
- Traces, metrics, and logs are exported over OTLP/HTTP to an OpenTelemetry Collector, which forwards them to Grafana Cloud (Free tier). Export is off unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set, so tests and machines without a collector are unaffected.
- The correlation ID and W3C trace context travel from the API request through the outbox, RabbitMQ message headers, and consumers. They are stored in a new `outbox_events.trace_headers` column so event payloads and their idempotency digests do not change.
- Low-cardinality metrics cover scan transitions, claims, recoveries, outbox publishing and backlog, consumed events, and ingested findings. HTTP and database spans come from auto-instrumentation.
- URLs recorded on spans drop query strings, user info, and Telegram bot tokens.
- Later phases add scanner-worker telemetry, the Collector service, browser telemetry, dashboards and alert rules as code, and production wiring on the DigitalOcean Droplet.

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `observability`: adds requirements for the telemetry pipeline, URL redaction, metric cardinality, and trace propagation through the outbox.

## Impact

- `backend/shared/securehub/telemetry.py` (new), `observability.py`, `messaging.py`
- `backend/app/application.py` and `backend/workers/**` entry points
- `backend/domains/scans/orchestration.py`, `scans/workers/*`, `findings/findings_consumer.py`, `scans/scans_service.py`, `telegram/telegram_service.py`
- Alembic revision `0023` adds `outbox_events.trace_headers`
- `backend/requirements.txt` gains pinned OpenTelemetry packages
- Later phases: `services/scanners/`, `infrastructure/observability/`, compose files, `frontend/web`, deployment workflows, and docs
