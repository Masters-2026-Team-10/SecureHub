# Tasks

This change is a tracking document; its tasks represent the implementation of the 9 work items (WI-1 through WI-9) described in the design. Each WI task group maps to the Work steps in the design document.

## 1. WI-1 — Durable scan orchestration (outbox → relay → broker)

- [ ] 1.1 Add migration creating `outbox_event` table per ER diagram (`aggregate_type`, `aggregate_id`, `event_type`, `event_version`, `payload`, `status`, `publish_attempts`, `available_at`, `published_at`)
- [ ] 1.2 Make scan creation write `scan` + `job` + `outbox_event` atomically in one transaction; return `202 Accepted` (replace direct `execute_scan` dispatch in `backend/shared/securehub_app.py`)
- [ ] 1.3 Implement Outbox Relay worker polling unpublished rows and publishing to RabbitMQ job queues (at-least-once), marking rows published
- [ ] 1.4 Move scanner dispatch off the request path: workers consume from the broker instead of in-process `threading.Thread`/`BackgroundTasks.add_task`
- [ ] 1.5 Wire DLQ + redelivery/backoff policy

## 2. WI-2 — Job claim, lease, heartbeat, fencing tokens & reaper

- [ ] 2.1 Add migration for `scan_job` (`job_id`, `scan_id`, `job_type`, `state`, `worker_id`, `fencing_token`, `attempt_count`, `lease_expires_at`, timestamps)
- [ ] 2.2 Implement atomic claim (`UPDATE ... WHERE state='QUEUED'`) minting an increasing fencing token
- [ ] 2.3 Add heartbeat endpoint extending `lease_expires_at`; workers present fencing token on completion so stale workers are rejected
- [ ] 2.4 Implement reaper reclaiming expired-lease jobs; requeue or fail per `attempt_count`
- [ ] 2.5 Enforce documented state machine (`QUEUED → CLAIMED → RUNNING → COMPLETED | FAILED | CANCELLED | TIMED_OUT`) at persistence layer (CHECK constraints/transitions)

## 3. WI-3 — Idempotent findings ingest & immutable artifacts

- [ ] 3.1 Make findings ingest an idempotent consumer keyed on stable fingerprint + fencing token, safe under at-least-once redelivery
- [ ] 3.2 Persist raw scanner result artifacts with digests; version parsing per `contracts/scanners/result-v1.schema.json`
- [ ] 3.3 Add historical occurrence semantics (returned/not-observed) and coverage-aware current pointers

## 4. WI-4 — Domain-event-driven notifications

- [ ] 4.1 Emit `scan-completed` domain event (per `contracts/events/scan-completed-v1.json`) from outbox/relay instead of inline notification calls
- [ ] 4.2 Have Notification Service consume the event to fan out to in-app/Telegram (and future channels)

## 5. WI-5 — Service-owned data & decomposing the shared library

- [ ] 5.1 Extract domain logic into service-local packages (identity, scan, findings, notification, AI)
- [ ] 5.2 Give each service ownership of its tables (schema-per-service or separate databases)
- [ ] 5.3 Replace in-process shared calls with authenticated service-to-service delegation; keep public API contracts stable

## 6. WI-6 — Observability baseline

- [x] 6.1 Add OpenTelemetry SDKs to each service + a Collector; propagate end-to-end correlation IDs (request/project/scan/conversation)
- [x] 6.2 Emit metrics (latency, errors, queue depth, scan lifecycle) and structured logs
- [x] 6.3 Grafana Cloud (managed Prometheus, Loki and Tempo) with dashboards and alert rules as code; see the `observability-baseline` change
- [x] 6.4 Never export raw secrets, credentials, or private finding evidence as labels/logs

## 7. WI-7 — Gateway authentication + per-service authorization

- [ ] 7.1 Centralize AuthN at the gateway; enforce per-service AuthZ with signed internal service tokens
- [ ] 7.2 Implement idempotency-key handling and rate-limit behavior per the API spec
- [ ] 7.3 Add CSRF protection for cookie-based deployments

## 8. WI-8 — Restricted execution-zone hardening for scanner workers

- [ ] 8.1 Remove DB reachability from worker containers; require scoped, short-lived credentials
- [ ] 8.2 Enforce egress allow-lists and DAST SSRF/redirect revalidation
- [ ] 8.3 Apply resource and wall-clock time limits per job; ephemeral, wiped workspaces

## 9. WI-9 — External identity & private-repository access

- [ ] 9.1 Implement OIDC callbacks, verified-email invitation acceptance, account-linking, CSRF hardening (pending product decision)
- [ ] 9.2 Implement GitHub App installation + short-lived installation tokens + commit-pinned checkout (pending product decision)

## Workflow follow-up

- After implementation, run `~/.local/bin/graphify update .` and update `docs/README.md` current-implementation-status to reflect completed work items.
