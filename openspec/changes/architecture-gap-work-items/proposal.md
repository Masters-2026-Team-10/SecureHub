# Proposal

## Why

SecureHub's `docs/` describes a target architecture (transactional outbox, job claim/lease/fencing, idempotent findings ingest, domain-event notifications, service-owned data, observability, gateway auth, execution-zone hardening, external identity) while the current code implements a transitional architecture. This change enumerates, per target capability, the gap between the two and the ordered work items needed to close it.

## What Changes

- WI-1: Durable scan orchestration — add `outbox_event` table, atomic scan+job+outbox transaction, outbox relay worker, broker-based scanner dispatch, DLQ + redelivery.
- WI-2: Job claim, lease, heartbeat, fencing tokens & reaper — add `scan_job` table, CAS claim with fencing token, heartbeat endpoint, reaper, state machine constraints.
- WI-3: Idempotent findings ingest & immutable artifacts — idempotent consumer keyed on fingerprint + fencing token, raw artifact storage with digests, historical occurrence semantics.
- WI-4: Domain-event-driven notifications — emit `scan-completed` domain event from outbox/relay, Notification Service consumes it.
- WI-5: Service-owned data & decomposing the shared library — extract domain logic into service-local packages, service-owned tables, authenticated service-to-service delegation.
- WI-6: Observability baseline — OpenTelemetry SDKs + Collector, metrics and structured logs, Prometheus/Loki/Tempo/Grafana, no secret export.
- WI-7: Gateway authentication + per-service authorization — centralize AuthN, enforce per-service AuthZ, idempotency keys, rate limiting, CSRF protection.
- WI-8: Restricted execution-zone hardening for scanner workers — remove DB reachability, egress allow-lists, resource/time limits, ephemeral workspaces.
- WI-9: External identity & private-repository access — OIDC callbacks, GitHub App installation tokens, commit-pinned checkout (pending product decision).

## Capabilities

### New Capabilities

- None. This is a gap-analysis and work-item tracking document; no system behavior changes directly.

### Modified Capabilities

- None. This document tracks work against existing capabilities without changing their requirements.

## Impact

- `docs/exec-plans/architecture-gap-work-items.md` — the gap analysis document itself (migrated to this OpenSpec change)
- References `docs/design-docs/architecture-diagrams/` (05–08), `docs/observability.md`, `docs/api-specification.md`, `README.md`
- Work items map to backend migrations, worker implementations, observability tooling, gateway changes, and deployment configuration
