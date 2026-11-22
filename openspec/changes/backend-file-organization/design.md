# Design

## Context

See proposal.md - Why and What Changes for motivation and scope. Current state: dependency manifests live under `backend/shared/`, domain logic is in service-shaped folders under `backend/services/`, worker entrypoints are mixed with domain code, and per-service API entrypoints/Dockerfiles exist alongside the platform API. Constraints from the proposal:
- Build one Python image; use it for the platform API and backend worker containers; do not combine roles into one running container.
- The platform API remains the only control-plane API deployment; workers keep separate process lifecycles and commands.
- SAST and DAST workers retain separate images under `services/scanners/`.
- Preserve public API paths, request/response schemas, authorization checks, environment variable names, and database migration order.
- Do not remove a module or entrypoint until CI, Compose, scripts, tests, and documentation no longer depend on it.

## Goals / Non-Goals

**Goals:**
- `backend/requirements.txt` and `backend/requirements-dev.txt` as the single dependency manifests.
- `backend/domains/*/` as importable Python packages (underscore-only names, e.g. `ai_analysis`).
- `backend/app/application.create_app()` composes middleware, health/readiness/contract-status endpoints, and each domain's `register_routes(app)`.
- `backend/main.py` is a thin export of `create_app()`.
- Worker entrypoints under `backend/workers/` exposed as `python -m backend.workers.<role>`.
- No worker loop starts at `backend.main` import.

**Non-Goals:**
- Changing API contracts, routes, schemas, or authorization behavior.
- Combining API and worker roles into one container.
- Moving scanner images into the platform image.
- Relocating the test tree or root acceptance tests.

## Decisions

### `backend/app/application.py` for composition
**Decision:** `create_app()` lives in `backend/app/application.py`; `backend/main.py` exports `app = create_app()`. Session-to-identity middleware goes in `backend/app/middleware.py`.
**Rationale:** Keeps `main.py` thin and testable; composition and middleware are separately maintainable.
**Alternative considered:** Inline all composition in `main.py`. Rejected — grows unmaintainable as domains are added.

### Underscore-only domain package names
**Decision:** Domain packages use `backend/domains/<name>/` with `__init__.py`; `ai-analysis` becomes `ai_analysis` to be a valid Python import.
**Rationale:** Valid Python package imports without `sys.path` mutation or dynamic file loading.
**Alternative considered:** Keeping hyphenated names with import hooks. Rejected — violates the no-`sys.path` constraint.

### Worker entrypoints as separate modules
**Decision:** `backend/workers/scans/outbox_relay.py`, `recovery.py`, `events.py` and `backend/workers/findings/ingest_consumer.py`, each exposing a callable `run()` that does not start a loop at import time.
**Rationale:** Each worker is a separate Compose service from the same image; import-time safety prevents accidental loop startup when `backend.main` is imported.

## Risks / Trade-offs

[Duplicate route registration] Two domains register the same path. → Mitigation: `backend/shared/securehub/routing.py` rules govern path ownership; platform integration tests assert each domain contributes its route set exactly once.

[Database connection bottlenecks] One shared PostgreSQL pool. → Mitigation: verify the unified app does not exceed connection limits under concurrent load.

[RabbitMQ topology conflicts] All services declare the same `securehub.scanner` exchange/queues. → Mitigation: unified app declares topology once via shared `securehub.messaging` helpers.

[Environment variable collisions] `SERVICE_NAME`, `DATABASE_URL`, `RABBITMQ_URL`, `INTERNAL_TOKEN` set once. → Mitigation: ensure no service-specific overrides break other domains.

## Migration Plan

1. Move dependency manifests to `backend/`; update Dockerfile, CI, README, CONTRIBUTING.
2. Convert `backend/services/*/` to `backend/domains/*/` packages; qualify all imports; remove `sys.path`/`importlib` hacks.
3. Create `backend/app/application.py`, `backend/app/middleware.py`, `__init__.py` files; make `backend/main.py` a thin export.
4. Move worker entrypoints to `backend/workers/`; update Compose commands in both overlay files.
5. Audit and remove obsolete per-service API entrypoints/Dockerfiles only after all references are updated.
6. Run `pytest`, `python -m compileall`, both `docker compose config` checks, deployment validation, `git diff --check`; compare final test count and route/method set with baseline.

## Open Questions

None.
