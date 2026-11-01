# Scanner orchestration

This document describes the current RabbitMQ-backed scanner workflow implemented by migration `018`. PostgreSQL is authoritative for scan state and result acceptance. RabbitMQ transports work and events; it does not decide whether a worker result is current. All tables currently share one PostgreSQL schema.

## Tables and responsibilities

| Table | Responsibility |
| --- | --- |
| `scan_requests` | API-facing scan record: project, target, status, request idempotency, correlation, start/completion time, and failure reason. |
| `scan_jobs` | One durable execution record per scan: scanner type, target snapshot, retry count, current attempt, fencing counter, retry time, hard deadline, and cancellation timestamp. |
| `scan_attempts` | One row per worker claim. Records worker identity, attempt number, fencing token, lease/heartbeat timestamps, terminal attempt state, and failure details. A worker crash is recorded here even when no report was submitted. |
| `scan_attempt_results` | At most one submitted result per attempt. Stores scanner outcome, acceptance decision, raw scanner JSON in `raw_report_json` (`jsonb`), normalized result JSON, SHA-256 digest, byte size, and format metadata. No row is created when a worker dies before submitting a result. |
| `outbox_events` | Events committed with the state change that produced them. The relay publishes pending rows with publisher confirms and retries failures. Recovery republishes Findings events with no matching inbox marker after the redrive interval. |
| `inbox_events` | Deduplication marker committed with a consumer's database work. The row means that event was processed; there is no separate inbox status. |
| `findings` | Normalized findings for the scan. `attempt_id` and `fingerprint` link imported findings to their accepted worker attempt and make ingestion idempotent. |

Raw reports are evidence for internal use. They are not included in public API responses. The attempts endpoint returns lifecycle metadata, report digest, and byte size only. Raw reports are stored in PostgreSQL up to `RAW_SCAN_REPORT_MAX_BYTES` (default 50 MiB); MinIO/S3 is not configured for the scanner flow while the team considers object storage.

## Scan request and job statuses

`scan_requests.status` is the user/API view. `scan_jobs.state` is the execution-control view. They normally transition together, but each is stored separately because the job also holds retry, deadline, lease-pointer, and cancellation-control data.

| Status | Meaning |
| --- | --- |
| `QUEUED` | The job is ready for a worker. Its request, job, and outbox event are already committed. Recovery can publish a new event if no worker claims it. |
| `RUNNING` | A worker claimed the job. The current attempt and fencing token are recorded, and the worker must keep its lease alive. |
| `RETRY_WAIT` | An attempt failed or its lease expired, and the next bounded retry is waiting for `next_attempt_at`. |
| `PROCESSING_RESULTS` | A current attempt submitted an accepted `SUCCEEDED` or `INCOMPLETE` result. The Findings consumer is ingesting normalized findings before the scan is finalized. |
| `SUCCEEDED` | Findings ingestion completed for a successful scanner result. The Semgrep worker still succeeds when Semgrep reports only `level: "warn"` entries (per-file parse problems, rule timeouts); its bounded `warnings` summary is shown in the scan drawer. |
| `INCOMPLETE` | Findings ingestion completed, but the scanner reported `level: "error"` entries or otherwise partial coverage. The scan carries “Scanner reported errors; some files were not analyzed.” |
| `FAILED` | The scan cannot continue: the worker reported failure on the final attempt, attempts were exhausted, or the hard deadline expired. |
| `CANCELLATION_REQUESTED` | A running worker has been asked to stop. It checks the flag through heartbeat calls. |
| `CANCELLED` | A queued job was cancelled before claim, or a running attempt stopped/finalized after a cancellation request. |

The cancellation API does not interrupt `PROCESSING_RESULTS`: at that point a result has already been accepted and findings finalization is in progress. A queued/retry-wait request moves directly to `CANCELLED`; a running request first moves to `CANCELLATION_REQUESTED`.

The worker maps Semgrep's `errors` array by level: `warn` is a coverage warning on an otherwise successful scan, while `error` (or a missing level) makes the result `INCOMPLETE`. A warning summary (`count`, `syntax`, `timeouts`, `other`) travels in the accepted normalized result, and the scan list exposes it as `scannerWarnings` for the drawer. Raw error paths stay in the stored evidence, not the API.

## Attempt and result statuses

`scan_attempts.state` describes one execution attempt, not the overall scan. A claim creates a `RUNNING` attempt directly.

| Attempt state | Meaning |
| --- | --- |
| `RUNNING` | Worker owns the current attempt and is expected to renew its lease. |
| `SUCCEEDED` | Worker submitted a successful result that was accepted. |
| `INCOMPLETE` | Worker submitted a partial/incomplete result that was accepted for findings ingestion. |
| `FAILED` | Worker submitted a failed result. The job may enter `RETRY_WAIT` or become terminal. |
| `TIMED_OUT` | Recovery expired the worker lease or hard deadline. A retry is scheduled only if attempts and deadline allow it. |
| `CANCELLED` | The attempt stopped because the scan was cancelled, or cancellation was finalized after its lease expired. |

`scan_attempt_results.outcome` records the worker's submitted outcome (`SUCCEEDED`, `INCOMPLETE`, `FAILED`, or `CANCELLED`). `acceptance_status` records whether that result can affect the scan:

- `ACCEPTED`: the attempt and fencing token were current, its lease and hard deadline were valid, and cancellation was not requested.
- `LATE_SUPERSEDED`: the attempt was stale, its lease expired, or its fencing token no longer matched. The raw report remains stored as evidence but cannot replace the current result.
- `CANCELLED_NON_AUTHORITATIVE`: the worker submitted a result after cancellation was requested. The report is retained, but it cannot create findings or make the scan successful.

Malformed submissions are rejected before a result row is inserted. Reports are canonicalized as JSON before storage; `sha256` and `size_bytes` describe those canonical UTF-8 bytes.

## Event flow and recovery

1. The Scans API authorizes and validates the request, then commits `scan_requests`, `scan_jobs`, and `ScannerJobRequested` in one transaction. An optional `Idempotency-Key` returns the original scan for the same request body and returns `409` if reused with a different body.
2. The outbox relay publishes persistent messages to the durable SAST or DAST queue and marks the event published only after RabbitMQ confirms it. If publication fails, the relay retries the outbox row. If no worker claims a queued job within the 300-second default dispatch interval, Recovery schedules a redrive.
3. A worker receives one message (`prefetch_count=1`) and calls the Scans claim endpoint. A row lock permits one winner; the claim creates an attempt, increments the fencing counter, starts the lease, and returns the target snapshot. Workers have no database credentials.
4. The worker renews the lease while scanning, then submits the raw report and normalized result. Scans accepts only the current attempt/fencing token before lease expiry and the job hard deadline. The report, digest, size, result decision, and findings-ingestion outbox event commit together.
5. RabbitMQ delivery is acknowledged only after the worker receives a durable result response (or learns the delivery is already stale). A crash may cause message redelivery; a duplicate claim against a still-running job is rejected and acknowledged. Redelivery by itself does not create another attempt.
6. The Recovery role polls PostgreSQL (default 10 seconds), using row locks with `SKIP LOCKED`, so multiple replicas can run safely. It marks expired attempts `TIMED_OUT`, schedules bounded retries, and inserts a new outbox event when a retry is due. It also republishes a Findings event if its consumer has not committed the corresponding inbox marker within the 300-second default redrive interval. Duplicate event deliveries are safe because inbox writes and findings updates are idempotent. Default limits are three attempts, a 60-second lease, and a 600-second hard deadline. Retry delays start at 30 seconds and then 60 seconds, with up to 15 seconds of jitter. The hard deadline also prevents ongoing heartbeats from extending a job indefinitely.
7. The Findings consumer uses the attempt ID to load the accepted normalized JSON from PostgreSQL; large result bodies are not sent through RabbitMQ. It commits the inbox marker, finding inserts, and `FindingsIngested` outbox event together. The Scans event consumer verifies the project/scan/attempt/outcome and changes the scan to `SUCCEEDED` or `INCOMPLETE`.

Each service role can be replicated: outbox and recovery instances use PostgreSQL row locks, while RabbitMQ consumers use competing consumers and idempotent database writes. The current production Compose file runs single-node RabbitMQ, so broker high availability and operational dead-letter replay remain separate deployment work.

## Local schema setup

The Windows and Unix SecureHub wrappers apply every migration during `setup` and `local up`, including migration `018` against an existing PostgreSQL volume. Developers do not need to delete/rebuild the volume to get this schema. `local reset` is destructive and is only for intentionally discarding local data.
