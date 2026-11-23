# Tasks

## 1. Backend telemetry foundation

- [x] 1.1 Add `backend/shared/securehub/telemetry.py`: `configure_telemetry`, JSON log formatter with allow-listed fields and redaction, OTLP export gated on `OTEL_EXPORTER_OTLP_ENDPOINT`
- [x] 1.2 Instrument FastAPI, httpx, and psycopg; sanitize client and server span URLs
- [x] 1.3 Configure telemetry in the platform app and the four worker entry points
- [x] 1.4 Add Alembic revision `0023` for `outbox_events.trace_headers`; write it in every outbox insert
- [x] 1.5 Relay publishes trace headers under a PRODUCER span; consumers continue the trace under a CONSUMER span
- [x] 1.6 Add scan transition, claim, recovery, outbox, consumer, and findings metrics, plus outbox backlog gauges
- [x] 1.7 Replace backend `print` calls with structured logging
- [x] 1.8 Unit tests: redaction, correlation and trace round trip, URL sanitizing, bounded metric attributes

## 2. Scanner workers

- [x] 2.1 Add pinned OpenTelemetry SDK and OTLP exporter to the Semgrep and ZAP images
- [x] 2.2 Continue the trace in `_process_delivery`; inject `traceparent` and `x-correlation-id` into claim, heartbeat, and result calls
- [x] 2.3 Add scanner job duration and in-flight metrics; replace `print` with JSON logs

## 3. Collector

- [x] 3.1 Add `infrastructure/observability/otel-collector*.yaml` with OTLP, RabbitMQ, and host-metrics receivers; redaction and tail sampling; Grafana Cloud and debug exporters (PostgreSQL receiver deferred until a read-only `pg_monitor` role exists)
- [x] 3.2 Add the `otel-collector` service to `infrastructure/compose.yml` on the `control` and `scanner-control` networks
- [x] 3.3 Confirm local worker commands: not a bug; the local overlay inherits `command:` from the base file
- [x] 3.4 Extend the local launcher with Grafana Cloud configuration and a collector health check

## 4. Browser telemetry

- [x] 4.1 Lazy-load an OTel Web SDK module after first paint, behind `VITE_OTEL_ENABLED`
- [x] 4.2 Proxy same-origin `/otlp/` to the collector in `frontend/web/nginx.conf`
- [x] 4.3 Keep the bundle budget green and record evidence

## 5. Dashboards and alerts

- [x] 5.1 Dashboards as JSON: API, scan lifecycle, workers and queues, frontend (Core Web Vitals), infrastructure
- [x] 5.2 Alert rule group for 5xx rate, latency, DLQ depth, outbox age, scan failures, lease expirations, and missing telemetry (quota is left to Grafana Cloud's usage alerts; a broken export shows up as missing telemetry)
- [x] 5.3 `scripts/grafana_provision.py` and workflow 07: validate on pull requests, apply to Grafana Cloud on master with `GRAFANA_SA_TOKEN`

## 6. Production and docs

- [x] 6.1 Pass `GRAFANA_CLOUD_OTLP_TOKEN` and browser tracing into the production deploys (workflows 04 and 05, `deploy-droplet.sh`); the registry deploy also uploads the collector config and passes `--env-file`
- [x] 6.2 Smoke checks: OTLP POST through `/otlp/v1/traces` returns 200 and GET returns 403; the deploy reports the collector mode and fails if it is not running
- [x] 6.3 Write `docs/design-docs/observability-grafana-cloud.md`; update WI-6, the README observability status, operations notes and the deployment checklist
