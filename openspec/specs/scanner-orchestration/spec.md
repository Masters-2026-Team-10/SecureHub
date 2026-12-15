# Scanner Orchestration Specification

## Purpose

Describe the RabbitMQ-backed scanner workflow: PostgreSQL is authoritative for scan state and result acceptance; RabbitMQ transports work and events but does not decide whether a worker result is current. All tables share one PostgreSQL schema.

## Requirements

### Requirement: PostgreSQL is authoritative for scan state and result acceptance
PostgreSQL owns scan state and decides which attempt result is authoritative. RabbitMQ transports work and events only.

#### Scenario: RabbitMQ does not own scan state
- **WHEN** a worker result is submitted
- **THEN** PostgreSQL decides whether the result is current, not RabbitMQ

### Requirement: Table responsibilities
The scanner tables each have defined responsibilities.

#### Scenario: scan_requests
- **WHEN** a scan is requested
- **THEN** `scan_requests` records the API-facing scan record: project, target, status, request idempotency, correlation, start/completion time, and failure reason

#### Scenario: scan_jobs
- **WHEN** a scan is executed
- **THEN** `scan_jobs` records one durable execution record per scan: scanner type, target snapshot, retry count, current attempt, fencing counter, retry time, hard deadline, and cancellation timestamp

#### Scenario: scan_attempts
- **WHEN** a worker claims a job
- **THEN** `scan_attempts` records one row per worker claim: worker identity, attempt number, fencing token, lease/heartbeat timestamps, terminal attempt state, and failure details
- **AND** a worker crash is recorded even when no report was submitted

#### Scenario: scan_attempt_results
- **WHEN** a worker submits a result
- **THEN** `scan_attempt_results` stores at most one result per attempt: scanner outcome, acceptance decision, raw scanner JSON in `raw_report_json` (`jsonb`), normalized result JSON, SHA-256 digest, byte size, and format metadata
- **AND** no row is created when a worker dies before submitting a result

#### Scenario: outbox_events
- **WHEN** a state change occurs
- **THEN** `outbox_events` records events committed with the state change; the relay publishes pending rows with publisher confirms and retries failures

#### Scenario: inbox_events
- **WHEN** a consumer commits database work
- **THEN** `inbox_events` records a deduplication marker; the row means the event was processed

#### Scenario: findings
- **WHEN** findings are ingested
- **THEN** `findings` stores normalized findings for the scan; `attempt_id` links imported findings to their accepted worker attempt, and uniqueness on `(project_id, scan_id, fingerprint)` makes ingestion idempotent per scan

### Requirement: Raw reports are internal evidence
Raw reports are evidence for internal use and are not included in public API responses.

#### Scenario: Raw report storage
- **WHEN** a raw report is stored
- **THEN** it is stored in PostgreSQL up to `RAW_SCAN_REPORT_MAX_BYTES` (default 50 MiB); MinIO/S3 is not configured while the team considers object storage

#### Scenario: Public API exposure
- **WHEN** the attempts endpoint returns data
- **THEN** it returns lifecycle metadata, report digest, and byte size only; raw report JSON is not returned

### Requirement: Scan request and job statuses
`scan_requests.status` is the user/API view; `scan_jobs.state` is the execution-control view. They normally transition together but are stored separately.

#### Scenario: QUEUED
- **WHEN** a job is ready for a worker
- **THEN** its request, job, and outbox event are committed; recovery can publish a new event if no worker claims it

#### Scenario: RUNNING
- **WHEN** a worker claims the job
- **THEN** the current attempt and fencing token are recorded, and the worker must keep its lease alive

#### Scenario: RETRY_WAIT
- **WHEN** an attempt fails or its lease expires
- **THEN** the next bounded retry waits for `next_attempt_at`

#### Scenario: PROCESSING_RESULTS
- **WHEN** a current attempt submits an accepted result
- **THEN** the Findings consumer is ingesting normalized findings before the scan is finalized

#### Scenario: SUCCEEDED
- **WHEN** findings ingestion completes for a successful scanner result
- **THEN** the scan is SUCCEEDED

#### Scenario: INCOMPLETE
- **WHEN** findings ingestion completes but the scanner reported errors or partial coverage
- **THEN** the scan is INCOMPLETE

#### Scenario: FAILED
- **WHEN** the scan cannot continue
- **THEN** the scan is FAILED: worker failure on the final attempt, attempts exhausted, or hard deadline expired

#### Scenario: CANCELLATION_REQUESTED
- **WHEN** a running worker is asked to stop
- **THEN** the worker checks the flag through heartbeat calls

#### Scenario: CANCELLED
- **WHEN** a queued job is cancelled before claim, or a running attempt stops after a cancellation request
- **THEN** the scan is CANCELLED

### Requirement: Cancellation does not interrupt PROCESSING_RESULTS
The cancellation API does not interrupt `PROCESSING_RESULTS` because a result has already been accepted and findings finalization is in progress.

#### Scenario: Cancellation timing
- **WHEN** a queued or retry-wait request is cancelled
- **THEN** it moves directly to CANCELLED
- **AND** when a running request is cancelled, it first moves to CANCELLATION_REQUESTED

### Requirement: Attempt and result statuses
`scan_attempts.state` describes one execution attempt, not the overall scan.

#### Scenario: Attempt states
- **WHEN** a claim creates an attempt
- **THEN** it is RUNNING
- **AND** accepted results are SUCCEEDED or INCOMPLETE
- **AND** failed submissions are FAILED
- **AND** expired leases or hard deadlines are TIMED_OUT
- **AND** cancellation stops are CANCELLED

#### Scenario: Result outcome and acceptance
- **WHEN** a worker submits an outcome
- **THEN** `outcome` records what the worker submitted (`SUCCEEDED`, `INCOMPLETE`, `FAILED`, or `CANCELLED`)
- **AND** `acceptance_status` records whether the result can affect the scan: `ACCEPTED`, `LATE_SUPERSEDED`, or `CANCELLED_NON_AUTHORITATIVE`

### Requirement: Malformed submissions and canonicalization
Malformed submissions are rejected before a result row is inserted. Reports are canonicalized as JSON before storage.

#### Scenario: Canonical bytes
- **WHEN** a report is stored
- **THEN** `sha256` and `size_bytes` describe the canonical UTF-8 bytes

### Requirement: Event flow and recovery
The scanner event flow commits state changes transactionally, publishes through the relay, and recovers from failures.

#### Scenario: Scan creation commits atomically
- **WHEN** the Scans API authorizes and validates a request
- **THEN** it commits `scan_requests`, `scan_jobs`, and `ScannerJobRequested` in one transaction
- **AND** an optional `Idempotency-Key` returns the original scan for the same request body and returns `409` if reused with a different body

#### Scenario: Outbox relay publication
- **WHEN** the outbox relay publishes a persistent message
- **THEN** it marks the event published only after RabbitMQ confirms publication
- **AND** if publication fails, the relay retries the outbox row

#### Scenario: Redrive after no claim
- **WHEN** no worker claims a queued job within the 300-second default dispatch interval
- **THEN** Recovery schedules a redrive

#### Scenario: Worker claim
- **WHEN** a worker receives one message with `prefetch_count=1`
- **THEN** it calls the Scans claim endpoint; a row lock permits one winner; the claim creates an attempt, increments the fencing counter, starts the lease, and returns the target snapshot
- **AND** workers have no database credentials

#### Scenario: Result submission
- **WHEN** a worker submits the raw report and normalized result
- **THEN** Scans accepts only the current attempt/fencing token before lease expiry and the job hard deadline
- **AND** the report, digest, size, result decision, and findings-ingestion outbox event commit together

#### Scenario: Delivery acknowledgment
- **WHEN** a worker receives a durable result response or learns the delivery is stale
- **THEN** RabbitMQ delivery is acknowledged
- **AND** a duplicate claim against a still-running job is rejected and acknowledged
- **AND** redelivery by itself does not create another attempt

#### Scenario: Recovery role
- **WHEN** Recovery polls PostgreSQL (default 10 seconds) with row locks and `SKIP LOCKED`
- **THEN** it marks expired attempts `TIMED_OUT`, schedules bounded retries, and inserts a new outbox event when a retry is due
- **AND** it republishes a Findings event if its consumer has not committed the corresponding inbox marker within the 300-second default redrive interval
- **AND** default limits are three attempts, a 60-second lease, and a 600-second hard deadline
- **AND** retry delays start at 30 seconds and then 60 seconds, with up to 15 seconds of jitter

#### Scenario: Findings consumer
- **WHEN** the Findings consumer processes an event
- **THEN** it loads the accepted normalized JSON from PostgreSQL by attempt ID
- **AND** it commits the inbox marker, finding inserts, and `FindingsIngested` outbox event together
- **AND** large result bodies are not sent through RabbitMQ

#### Scenario: Scan event consumer finalization
- **WHEN** the Scans event consumer verifies the project, scan, attempt, and outcome
- **THEN** it changes the scan to `SUCCEEDED` or `INCOMPLETE`

### Requirement: Replicable service roles
Each service role can be replicated safely.

#### Scenario: Outbox and recovery replication
- **WHEN** outbox and recovery instances run
- **THEN** they use PostgreSQL row locks so multiple replicas can run safely

#### Scenario: RabbitMQ consumer replication
- **WHEN** RabbitMQ consumers run
- **THEN** they use competing consumers and idempotent database writes
