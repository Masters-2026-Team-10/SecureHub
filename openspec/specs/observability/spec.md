# Observability Specification

## Purpose

Enable an operator to answer "What happened to scan `12345` from creation until completion?" using `scan_id`, `job_id`, and `correlation_id`, through structured logging, distributed tracing, metrics, audit logging, and alerting.

## Requirements

### Requirement: End-to-end traceability of a scan
An operator must be able to trace a scan from creation to completion using `scan_id`, `job_id`, and `correlation_id`.

#### Scenario: Correlation ID follows a request end to end
- **WHEN** a request flows through the system
- **THEN** a correlation ID follows it: API request > Scan Service > Outbox > RabbitMQ > Worker > Findings Service
- **AND** the correlation ID is stored on the outbox event and in the job message

### Requirement: Structured logging
Logs are structured (JSON) with required fields where applicable.

#### Scenario: Log fields
- **WHEN** a service emits a log entry
- **THEN** it includes: timestamp, service, level, message, scan_id, job_id, project_id, worker_id, correlation_id, request_id, event_id

#### Scenario: No secrets in logs
- **WHEN** a log entry is written
- **THEN** it must not contain passwords, access tokens, API keys, full source code, authentication cookies, or unnecessary personal information

### Requirement: Distributed tracing without sensitive payloads
Tracing propagates the correlation ID end to end but must not expose sensitive payloads.

#### Scenario: Trace propagation
- **WHEN** a worker continues a trace
- **THEN** it uses the correlation ID stored on the outbox event and job message

### Requirement: Metrics collection
Metrics are emitted for API, RabbitMQ, Scan Service, workers, findings, and AI.

#### Scenario: API metrics
- **WHEN** the API serves requests
- **THEN** it emits: request rate, error rate, latency, authentication failures, authorization failures, rate-limit events

#### Scenario: RabbitMQ metrics
- **WHEN** RabbitMQ is in use
- **THEN** it emits: queue depth, message age, consumer count, unacknowledged messages, redeliveries, DLQ count

#### Scenario: Scan Service metrics
- **WHEN** the Scan Service runs
- **THEN** it emits: scans created, scan duration, queue wait time, claim failures, lease expirations, reaped jobs, cancellation count, timeout count

#### Scenario: Worker metrics
- **WHEN** scanner workers run
- **THEN** they emit: CPU, memory, disk usage, scanner execution duration, scanner failure rate, network errors

#### Scenario: Findings metrics
- **WHEN** findings are ingested
- **THEN** metrics include: findings per scan, ingestion failures, duplicate findings, processing latency

#### Scenario: AI metrics
- **WHEN** AI endpoints are called
- **THEN** metrics include: requests, latency, token usage, provider errors, rate limits, estimated cost

### Requirement: Audit logging
Security-sensitive actions are recorded in an append-oriented log that ordinary users cannot modify.

#### Scenario: Audited actions
- **WHEN** a security-sensitive action occurs
- **THEN** it is recorded: user logged in, project created, user added to project, scan initiated, scan cancelled, finding suppressed, finding resolved, AI summary requested, project credentials changed

#### Scenario: Audit record fields
- **WHEN** an audit record is written
- **THEN** it includes: actor, action, target resource, timestamp, outcome, correlation ID

### Requirement: Alerting candidates
Observable conditions that should trigger alerts are defined.

#### Scenario: Worker health alerts
- **WHEN** claim failures or lease expirations rise
- **THEN** it indicates a worker health problem

#### Scenario: DLQ alert
- **WHEN** DLQ count is above zero
- **THEN** it should alert

#### Scenario: Queue age alert
- **WHEN** queue message age exceeds expected wait
- **THEN** it should alert

#### Scenario: Authorization spike alert
- **WHEN** authorization failures spike
- **THEN** it may indicate account compromise

#### Scenario: AI cost alert
- **WHEN** AI token or cost growth is unusual
- **THEN** it should alert
