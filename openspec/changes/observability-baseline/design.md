# Design

## Context

See proposal.md. Current state:
- `observability.py` sets a correlation-ID `ContextVar` and response header; no logger, message, or worker reads it.
- Workers log with `print(..., flush=True)`; there is no logging configuration.
- Scans already carry a per-scan `correlationId` in `ScannerJobRequested` payloads; other events do not.
- Production runs on one DigitalOcean Droplet (`s-4vcpu-8gb`) with Docker Compose.

Constraints:
- Never export secrets, credentials, private code, or finding evidence (`observability` spec, engineering standards).
- Event payloads are versioned contracts and their SHA-256 digests back inbox idempotency; they must not change.
- Grafana Cloud Free limits (confirm at grafana.com/pricing): about 10k active metric series, about 50 GB/month of logs and traces, 14-day retention.

## Goals / Non-Goals

**Goals:**
- One trace per scan, from the browser request through the API, outbox, broker, scanner worker, and findings consumer.
- Structured, redacted JSON logs that carry `correlation_id`, `trace_id`, and `span_id`.
- Metrics for API latency and errors, scan lifecycle, queues, and findings, within the free-tier series budget.
- Dashboards and alert rules kept as code.

**Non-Goals:**
- Self-hosting Prometheus, Loki, Tempo, or Grafana.
- LLM, prompt, or agent tracing (out of scope in #67).
- The audit-log requirement of the `observability` spec, which is a separate change.

## Decisions

### Grafana Cloud Free is the only Grafana
Issue #67 proposed a self-hosted stack. Grafana Cloud Free costs nothing at this project's volume and avoids running Prometheus, Loki, and Tempo on the Droplet. One stack serves every environment; `deployment.environment` separates `production` from `local-<developer>`. Moving to self-hosting later changes only the Collector exporter.

### Applications send OTLP/HTTP to a Collector, never straight to Grafana Cloud
The Collector holds the Grafana Cloud token, applies redaction and tail sampling in one place, and adds RabbitMQ, PostgreSQL, and host metrics. Applications need only `OTEL_EXPORTER_OTLP_ENDPOINT`. With no endpoint set, the SDK does not start, so unit tests and collector-less machines never attempt export. Without Grafana Cloud credentials the Collector uses a `debug` exporter.

### Trace context is stored beside the outbox row
`outbox_events.trace_headers` (jsonb, default `{}`) holds `traceparent` and `x-correlation-id` captured when the row is written. The relay opens a PRODUCER span under that context and publishes the headers as AMQP message headers. Consumers extract them and open a CONSUMER span. Putting them in the payload instead would change versioned contracts and the inbox idempotency digests.

### Logs use an allow-list of structured fields
`JsonFormatter` emits fixed fields plus an allow-listed set of `extra=` keys (`scan_id`, `job_id`, `event_id`, `error_type`, and others in `LOG_FIELDS`). Messages pass through the existing `redaction.redact`. For exceptions, only the type name is logged, matching the existing practice. `httpx` and `httpcore` log at WARNING because their INFO lines include request URLs, and Telegram URLs contain the bot token.

### URLs on spans are sanitized at the source
Client spans (`http.url`, `url.full`) and server spans (`http.url`) keep scheme, host, and path only. `/bot<token>` path segments become `/bot[REDACTED]`. Database spans keep parameterized SQL without parameters. The Collector adds a second redaction layer in a later phase.

### Metric attributes are bounded
Metric attributes are limited to bounded values: `status`, `scan_type` (`SAST`, `DAST`, `OTHER`), `outcome`, `reason`, `routing_key`, and `event_type`. Project, scan, job, attempt, worker, and user IDs appear only on spans and logs. A unit test enforces this.

### Dashboards and alerts are JSON applied by a GitHub Action
Dashboards (`observability/grafana/dashboards/`) and one alert rule group (`grafana/alerts/`) are plain Grafana JSON with fixed UIDs. `scripts/grafana_provision.py --check` validates them on pull requests; after a merge to master, workflow 07 runs `--apply` with the `GRAFANA_SA_TOKEN` (Editor service account) secret. The script writes dashboards with `overwrite` and replaces the whole rule group, so the repository is the source of truth and removed rules disappear. This is used instead of Terraform because it needs no state backend and the JSON is reviewable directly. Dashboards select datasources through variables; alert queries get the Prometheus datasource UID at apply time. The script never changes notification policies: alerts use the stack's default contact point.

The collector copies `service.name`, `deployment.environment` and `rabbitmq.queue.name` from resource attributes onto metric datapoints, because Grafana Cloud does not put resource attributes on series. A `signaltometrics` connector turns browser web-vital spans into LCP, INP and CLS histograms before trace sampling.

### Production export is opt-in
The deploy workflows pass the Grafana Cloud token and enable browser tracing only when the repository variable `OBSERVABILITY_EXPORT_ENABLED` is `true`. Otherwise the Droplet's collector runs in log-only mode. Dashboards and alerts are applied regardless, so they are ready when export is turned on.

### Phased delivery
1. Backend foundation (this change's first PR).
2. Scanner workers propagate context into claim, heartbeat, and result calls.
3. Collector service in Compose, with the Grafana Cloud or debug exporter.
4. Browser telemetry, lazy-loaded and sent to a same-origin `/otlp` path proxied by nginx.
5. Dashboards and alert rules managed with the Grafana Terraform provider.
6. Production wiring on the Droplet, smoke checks, and the Grafana Cloud setup guide.

## Risks / Trade-offs

- **Free-tier quota:** tail sampling and bounded attributes keep volume low. An alert at 80% of quota is planned.
- **Metric counts inside transactions:** a counter can over-count by one if a transaction rolls back after the count. This is accepted for operational metrics.
- **Third-party hosting:** telemetry leaves the Droplet. Redaction at both the source and the Collector, plus write-only access-policy tokens, limit what an exposed token or dataset reveals.
