# Architecture gap analysis & work items

> Status: **Working document** produced from a knowledge-graph analysis of the repository
> (see [graphify index](../graphify-out/GRAPH_REPORT.md)).
>
> The architecture documents under `docs/` describe the **target** architecture. The
> current code implements a **transitional** architecture. This file enumerates, per
> target capability, the concrete gap between the two and the ordered work items needed
> to close it. It complements the narrative audit in the root
> [`README.md` → Current implementation status](../README.md#current-implementation-status)
> by tying each gap to specific files, symbols, and migrations.

## How this was derived

The repository was indexed into a knowledge graph (502 nodes, 1049 edges, 33 communities).
Code symbols were extracted structurally (AST); the target-architecture concepts were
extracted from `docs/architecture-diagrams/05–08`, `docs/observability.md`,
`docs/api-specification.md`, and `README.md`. Traversing from a target concept to the
nearest implemented symbol exposes the gap. Example: the concept
**Transactional Outbox** resolves only to `scan_requests` in `001_init.sql` and to
`execute_scan()` / `scan()` in `backend/shared/securehub_app.py` — i.e. there is no outbox
table and no relay, only synchronous, process-local dispatch.

Legend: each work item lists **Evidence** (what exists today) and **Work** (what to build).

---

## WI-1 — Durable scan orchestration (outbox → relay → broker)

**Target:** [05-logical-architecture.md](architecture-diagrams/05-logical-architecture.md)
"Transactional Outbox", "Outbox Relay", "RabbitMQ Job Queues | DLQ";
[06-scan-creation.md](architecture-diagrams/06-scan-creation.md);
[08-entity-relationship-diagram.md](architecture-diagrams/08-entity-relationship-diagram.md)
`OUTBOX_EVENT`.

**Evidence (current):**
- Scan creation calls `execute_scan()` directly via `BackgroundTasks.add_task(...)`
  (`backend/shared/securehub_app.py` `scan()` ~L919–936) and `threading.Thread(...)`
  (L305, L899). Execution is process-local; a service restart interrupts in-flight jobs.
- RabbitMQ exists only as an unused optional `future-infrastructure` profile
  (`infrastructure/local/compose.yml` L28–32, `infrastructure/digitalocean/compose.production.yml` L102–107).
- No `outbox_event` table exists in any Alembic revision (`backend/alembic/versions/0001–0021`; revision `0019` is intentionally absent from the chain).

**Work:**
1. Add migration creating `outbox_event` per ER diagram (`aggregate_type`, `aggregate_id`,
   `event_type`, `event_version`, `payload`, `status`, `publish_attempts`, `available_at`, `published_at`).
2. Make scan creation write `scan` + `job` + `outbox_event` atomically in one transaction, then
   return `202 Accepted` (replace the direct `execute_scan` dispatch).
3. Implement an **Outbox Relay** worker that polls unpublished rows and publishes to RabbitMQ
   job queues (at-least-once), marking rows published.
4. Move scanner dispatch off the request path: workers consume from the broker instead of
   in-process threads.
5. Wire DLQ + redelivery/backoff policy.

---

## WI-2 — Job claim, lease, heartbeat, fencing tokens & reaper

**Target:** [07-worker-claim.md](architecture-diagrams/07-worker-claim.md);
[05-logical-architecture.md](architecture-diagrams/05-logical-architecture.md)
"Scan State Machine", "CAS claim + fencing token", "Lease + heartbeat", "Reaper recovers expired jobs".

**Evidence (current):**
- `scan_requests` has a single free-text `status` column (`001_init.sql` L5). There is no
  `scan_job` entity, no `worker_id`, no `fencing_token`, no `lease_expires_at`, no `attempt_count`.
- No compare-and-set claim path; the state machine
  (`QUEUED → CLAIMED → RUNNING → COMPLETED | FAILED | CANCELLED | TIMED_OUT`) is not represented in the schema.

**Work:**
1. Add migration for `scan_job` (`job_id`, `scan_id`, `job_type`, `state`, `worker_id`,
   `fencing_token`, `attempt_count`, `lease_expires_at`, timestamps).
2. Implement atomic claim (`UPDATE ... WHERE state='QUEUED'` returning the row) that mints an
   increasing fencing token.
3. Add heartbeat endpoint that extends `lease_expires_at`; workers must present their fencing token
   on completion so a stale worker is rejected.
4. Implement a **reaper** that reclaims jobs whose lease expired and requeues or fails them per
   `attempt_count`.
5. Enforce the documented state machine at the persistence layer (CHECK constraints / transitions).

---

## WI-3 — Idempotent findings ingest & immutable artifacts

**Target:** [05-logical-architecture.md](architecture-diagrams/05-logical-architecture.md)
"Findings Service — Idempotent Ingest"; "At-Least-Once Delivery + Idempotent Consumers".

**Evidence (current):**
- `findings` has `UNIQUE(scan_id, scanner, rule_id, location)` (`001_init.sql` L6) — a partial
  dedup key, but ingest is a direct import inside the scan execution path, not an idempotent
  consumer of broker messages.
- No raw artifact storage, checksums, or immutable occurrence snapshots
  (MinIO is an inactive legacy box in the current diagram).

**Work:**
1. Make findings ingest an idempotent consumer keyed on a stable fingerprint + fencing token,
   safe under at-least-once redelivery.
2. Persist raw scanner result artifacts with digests; version parsing per
   `contracts/scanners/result-v1.schema.json`.
3. Add historical occurrence semantics (returned / not-observed) and coverage-aware current pointers.

---

## WI-4 — Domain-event-driven notifications

**Target:** [05-logical-architecture.md](architecture-diagrams/05-logical-architecture.md)
"Domain Events" → Notification Service.

**Evidence (current):**
- Notifications are written directly to PostgreSQL by the service
  (`backend/services/notifications/main.py`, `002_local_workflows.sql` `notifications`,
  `007_telegram.sql` `enqueue_telegram_notification`); there is no domain-event subscription path.

**Work:**
1. Emit a `scan-completed` domain event (per `contracts/events/scan-completed-v1.json`) from the
   outbox/relay rather than calling notification logic inline.
2. Have the Notification Service consume the event to fan out to in-app / Telegram (and future channels).

---

## WI-5 — Service-owned data & decomposing the shared library

**Target:** [05-logical-architecture.md](architecture-diagrams/05-logical-architecture.md)
"each service with its durable store"; repository-structure ownership rules.

**Evidence (current):**
- All domain services import one monolithic module, `backend/shared/securehub_app.py` (~1000+ lines,
  shared `db()`, `membership()`, `actor()`, scan/AI/notification/telegram logic), and share a single
  PostgreSQL schema. `docs/repository-structure.md` and `README.md` L113/L441 label this transitional.

**Work:**
1. Extract domain logic into service-local packages (identity, scan, findings, notification, AI).
2. Give each service ownership of its tables (schema-per-service or separate databases).
3. Replace in-process shared calls with authenticated service-to-service delegation
   (see WI-7). Keep public API contracts stable.

---

## WI-6 — Observability baseline (metrics, logs, traces, correlation IDs)

**Target:** [observability.md](observability.md);
[05-logical-architecture.md](architecture-diagrams/05-logical-architecture.md) "Observability".

**Evidence (current):**
- No OpenTelemetry instrumentation, Collector, Prometheus, Loki, Tempo, or Grafana anywhere in the
  repo. Only `/health` and `/ready` endpoints (`backend/services/api-gateway/main.py`) and container
  logs. `README.md` L1139/L1151 marks this Missing.

**Work:**
1. Add OpenTelemetry SDKs to each service + a Collector; propagate end-to-end correlation IDs
   (request / project / scan / conversation).
2. Emit metrics (latency, errors, queue depth, scan lifecycle) and structured logs.
3. Deploy Prometheus + Loki + Tempo + Grafana with dashboards and alert rules.
4. Never export raw secrets, credentials, or private finding evidence as labels/logs.

---

## WI-7 — Gateway authentication + per-service authorization

**Target:** [api-specification.md](api-specification.md);
[05-logical-architecture.md](architecture-diagrams/05-logical-architecture.md) "API Gateway — TLS | AuthN | Rate Limit".

**Evidence (current):**
- Gateway forwards and adds a session header (`backend/services/api-gateway/main.py`
  `add_session_header`, `proxy`); authorization is enforced inside the shared app via
  `membership()` / `actor()` / `require_platform_admin()`. Idempotency keys and rate limiting are
  not implemented; Redis rate limiting is not connected.

**Work:**
1. Centralize AuthN at the gateway; enforce per-service AuthZ with signed internal service tokens.
2. Implement idempotency-key handling and rate-limit behavior per the API spec.
3. Add CSRF protection for cookie-based deployments (currently noted as unimplemented).

---

## WI-8 — Restricted execution-zone hardening for scanner workers

**Target:** [05-logical-architecture.md](architecture-diagrams/05-logical-architecture.md)
"Restricted Execution Zone" note (no DB credentials, restricted egress, ephemeral workspace,
resource/time limits, scoped credentials, DAST SSRF/redirect controls).

**Evidence (current):**
- `services/scanners/semgrep/worker.py` and `services/scanners/zap/worker.py` run a plain
  `ThreadingHTTPServer` on `0.0.0.0:8000`. Workers are isolated by Compose networks but the
  documented constraints (no DB creds, egress allow-list, ephemeral workspace, scoped credentials)
  are not enforced end-to-end. DAST target ownership is asserted, not verified (`README.md` L488).

**Work:**
1. Remove any DB reachability from worker containers; require scoped, short-lived credentials.
2. Enforce egress allow-lists and DAST SSRF/redirect revalidation.
3. Apply resource and wall-clock time limits per job; ephemeral, wiped workspaces.

---

## WI-9 — External identity & private-repository access (product-scope decisions)

**Target:** README "Missing or incomplete"; blueprint review comments 0–1.

**Evidence (current):**
- Only database-backed authentication exists (`005_database_auth.sql`, `authentication` service).
  Okta/Google/Microsoft OIDC screens are placeholders; no GitHub App / short-lived installation
  token flow; private repositories unsupported (`README.md` L192, L1125–1127).

**Work (pending product decision on scope):**
1. Implement OIDC callbacks, verified-email invitation acceptance, account-linking, CSRF hardening.
2. Implement GitHub App installation + short-lived installation tokens + commit-pinned checkout.

---

## Suggested sequencing

| Phase | Work items | Rationale |
| --- | --- | --- |
| 1. Correctness foundation | WI-1, WI-2 | Durable state machine + outbox is the prerequisite for retries, cancellation, and multi-target batches. |
| 2. Decouple consumers | WI-3, WI-4 | Idempotent ingest + domain events make at-least-once delivery safe. |
| 3. Secure the boundary | WI-7, WI-8 | AuthN/AuthZ split and execution-zone hardening protect the now-distributed system. |
| 4. Operability | WI-6 | Observability is required before running distributed workers in production. |
| 5. Decompose | WI-5 | Service-owned data last — it depends on stable inter-service contracts from phases 1–3. |
| 6. Product scope | WI-9 | Independent track gated on identity/GitHub-App product decisions. |

## Related documents

- [docs/README.md](README.md) — architecture package index
- [Logical architecture & trust boundaries](architecture-diagrams/05-logical-architecture.md)
- [Scan creation flow](architecture-diagrams/06-scan-creation.md) ·
  [Worker claim flow](architecture-diagrams/07-worker-claim.md) ·
  [Entity relationship diagram](architecture-diagrams/08-entity-relationship-diagram.md)
- [API specification](api-specification.md) · [Observability](observability.md) ·
  [Repository structure](repository-structure.md)
- Root [`README.md` → Current implementation status](../README.md#current-implementation-status)
