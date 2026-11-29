# Design

## Context

See proposal.md - Why and What Changes for motivation and scope. The current state: SecureHub deploys multiple control-plane API containers with overlapping domain routes. The target state from `docs/design-docs/architecture-diagrams/05-logical-architecture.md` is one platform API image with separately managed worker processes.

Constraints carried from the proposal:
- Build one Python image and use it for the platform API and backend worker containers; do not combine those roles into one running container.
- The platform API remains the only control-plane API deployment; scan/recovery/event/ingest workers keep separate process lifecycles and commands.
- SAST and DAST workers retain separate images and dependencies under `services/scanners/`.
- Preserve public API paths, request/response schemas, authorization checks, environment variable names, and database migration order.
- Do not remove a module or entrypoint until CI, Compose, scripts, tests, and documentation no longer depend on it.

## Goals / Non-Goals

**Goals:**
- A single `backend/main.py` FastAPI application composing all domain route registrars.
- Health, readiness, and contract-status endpoints on the unified app.
- Worker entrypoints (`backend/workers/scans/outbox_relay`, `backend/workers/scans/recovery`, `backend/workers/scans/events`, `backend/workers/findings/ingest_consumer`) launched as separate Compose services from the same image.
- No worker loop starts at API import or startup.

**Non-Goals:**
- Changing API contracts, routes, schemas, or roles (covered by the `api` spec, unchanged).
- Merging scanner images into the platform image.
- Moving all unit tests into `backend`; cross-domain tests stay under `tests/unit`.

## Decisions

### One FastAPI app in `backend/main.py`
**Decision:** `backend/main.py` is a thin export of `backend.app.application.create_app()`, which composes shared middleware, health/readiness/contract-status endpoints, and each domain's `register_routes(app)` function.
**Rationale:** Keeps the entrypoint thin and testable; composition logic lives in `backend/app/application.py`; session-to-identity middleware lives in `backend/app/middleware.py`.
**Alternative considered:** Putting all composition inline in `backend/main.py`. Rejected — it grows unmaintainable as domains are added.

### Worker entrypoints under `backend/workers/`
**Decision:** Worker roles are `python -m backend.workers.scans.outbox_relay`, `python -m backend.workers.scans.recovery`, `python -m backend.workers.scans.events`, and `python -m backend.workers.findings.ingest_consumer`.
**Rationale:** Each worker is a process entrypoint that imports domain logic without starting loops at import time; Compose runs each as a separate service from the same image.
**Alternative considered:** Bundling all workers into one container with multiple processes. Rejected — violates separate lifecycle/scaling constraint.

### Compose uses one base image for API and workers
**Decision:** `infrastructure/compose.yml` (base) plus local/DigitalOcean overlays reference the same backend image for `platform` and each worker service; scanner images stay separate.
**Rationale:** Reduces image build/push surface; worker commands differ only by module entrypoint.
**Alternative considered:** Per-role images. Rejected — duplicates the dependency set for no behavioral gain.

## Risks / Trade-offs

[Duplicate route registration] Two domains could register the same path. → Mitigation: `backend/shared/securehub/routing.py` rules govern which service owns each path; platform integration tests assert each domain contributes its route set exactly once.

[Database connection bottlenecks] All services share one PostgreSQL connection pool. → Mitigation: verify the unified app does not exceed connection limits under concurrent load; declare topology once via shared `securehub.messaging` helpers.

[RabbitMQ topology conflicts] All services declare the same `securehub.scanner` exchange and queues. → Mitigation: unified app declares topology once; publishers/consumers use shared messaging helpers.

[Environment variable collisions] `SERVICE_NAME`, `DATABASE_URL`, `RABBITMQ_URL`, `INTERNAL_TOKEN` are set once for the unified service. → Mitigation: ensure no service-specific overrides break other domains.

## Migration Plan

1. Add `backend/main.py`, `backend/app/application.py`, `backend/app/middleware.py`, and `__init__.py` files.
2. Move dependency manifests to `backend/requirements.txt` and `backend/requirements-dev.txt`; update Dockerfile, CI, README, CONTRIBUTING.
3. Convert service-shaped folders to importable domain packages under `backend/domains/` with package-qualified imports.
4. Move worker entrypoints to `backend/workers/` and update Compose commands in both overlay files.
5. Audit and remove obsolete per-service API entrypoints after CI, Compose, scripts, tests, and docs no longer reference them.
6. Run `pytest`, `python -m compileall`, both Compose config checks, and `git diff --check`; compare final test collection and public route/method set with baseline.

## Open Questions

None.
