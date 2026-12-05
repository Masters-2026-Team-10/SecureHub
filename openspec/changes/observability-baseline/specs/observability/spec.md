# Observability Specification

## ADDED Requirements

### Requirement: Telemetry export pipeline
Every SecureHub process exports traces, metrics, and logs over OTLP/HTTP to an OpenTelemetry Collector, which forwards them to Grafana Cloud.

#### Scenario: Export is configured
- **WHEN** `OTEL_EXPORTER_OTLP_ENDPOINT` is set and `OTEL_SDK_DISABLED` is not `true`
- **THEN** the process exports traces, metrics, and logs to that endpoint
- **AND** its resource includes `service.name`, `service.version`, and `deployment.environment`

#### Scenario: Export is not configured
- **WHEN** no OTLP endpoint is set, or `OTEL_SDK_DISABLED` is `true`
- **THEN** the process writes JSON logs to stdout only and makes no export attempts

### Requirement: Trace propagation through the outbox
Trace context and the correlation ID survive the transactional outbox and the broker.

#### Scenario: Outbox row keeps the producer context
- **WHEN** an outbox event is written inside a traced request or consumer
- **THEN** its `trace_headers` column stores `traceparent` and `x-correlation-id`
- **AND** the event payload is unchanged

#### Scenario: Consumer continues the trace
- **WHEN** a consumer receives a message published by the relay
- **THEN** its CONSUMER span belongs to the producer's trace
- **AND** the correlation ID is restored for its logs, or replaced when the header is not a bounded safe identifier

### Requirement: No secrets in telemetry URLs
URLs recorded on spans never include query strings, user info, or Telegram bot tokens.

#### Scenario: Outbound request to the Telegram Bot API
- **WHEN** an instrumented HTTP client calls `https://api.telegram.org/bot<token>/method?args`
- **THEN** the span records `https://api.telegram.org/bot[REDACTED]/method`

#### Scenario: Inbound request with a query string
- **WHEN** the API serves `/callback?code=<one-time code>`
- **THEN** the server span records the URL without the query string

### Requirement: Bounded metric cardinality
Metric attributes take values from bounded sets.

#### Scenario: Per-entity identifiers stay off metrics
- **WHEN** a metric is recorded
- **THEN** none of its attributes is a project, scan, job, attempt, worker, or user identifier
