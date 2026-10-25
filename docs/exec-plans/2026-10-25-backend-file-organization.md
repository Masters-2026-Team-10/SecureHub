# Backend File Organization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build one Python backend image that runs the platform API and independently launched backend worker containers, with importable domain packages and Uvicorn, without changing API contracts or scanner isolation.

**Architecture:** Build one Python image from the complete `backend/` package. Run that image as the Uvicorn platform API container and as separate Compose containers for relay, recovery, event-consumer, and findings-ingest roles; each role keeps its own command, lifecycle, health/dependency configuration, and scaling. SAST and DAST remain separately built scanner images under `services/scanners/`.

**Tech Stack:** Python 3.12, FastAPI, pytest, Docker Compose, PostgreSQL, RabbitMQ.

**Spec:** `docs/design-docs/architecture-diagrams/05-logical-architecture.md`, `docs/design-docs/repository-structure.md`, and `backend/README.md`.

## Global Constraints

- Preserve public API paths, request/response schemas, authorization checks, environment variable names, and database migration order.
- Build one backend Python image and use it for the platform API and backend worker containers; do not combine those roles into one running container.
- The platform API remains the only control-plane API deployment; scan/recovery/event/ingest workers keep separate process lifecycles and commands.
- SAST and DAST workers retain separate images and dependencies under `services/scanners/`.
- PostgreSQL remains the source of truth; RabbitMQ remains the scanner and event transport.
- Do not remove a module or entrypoint until CI, Compose, scripts, tests, and documentation no longer depend on it.

## Review Focus

- Domain import paths, especially the `ai-analysis` directory, must become valid Python package imports without `sys.path` mutation or dynamic file loading.
- Worker commands must still resolve backend domain and shared modules when launched independently from the platform API.
- Backend tests must import the new `backend.*` packages from repository root; do not relocate unrelated tooling or acceptance tests in this change.
- Root acceptance tests and repository tooling tests must remain runnable from repository root.
- Scanner Docker builds must not inherit the platform API's runtime dependency set or filesystem layout.

---

### Task 1: Move backend dependency manifests to the backend root

**Files:**
- Move: `backend/shared/requirements.txt` → `backend/requirements.txt`
- Move: `backend/shared/requirements-dev.txt` → `backend/requirements-dev.txt`
- Modify: `backend/Dockerfile`
- Modify: `.github/workflows/01-backend-validation.yml`
- Modify: `README.md`
- Modify: `CONTRIBUTING.md`

**Interfaces:**
- Runtime install: `pip install -r backend/requirements.txt`
- Developer/test install: `pip install -r backend/requirements-dev.txt`

- [ ] **Step 1: Record current dependency and image references**

Find every reference to `backend/shared/requirements*.txt` and confirm the scanner Dockerfiles use their own dependency manifests or intentionally reuse only shared scanner code.

- [ ] **Step 2: Move the manifests and update all consumers**

Keep `requirements-dev.txt` including the backend runtime file with `-r requirements.txt`. Point the platform Dockerfile, CI cache/install steps, README, and contributor commands at the new paths.

- [ ] **Step 3: Verify dependency paths**

Run `rg "backend/shared/requirements" .` and expect no runtime, CI, or contributor references. Run `pip install --dry-run -r backend/requirements-dev.txt` in the configured Python 3.12 environment.

### Task 2: Convert service-shaped folders into importable domain packages

**Files:**
- Move: `backend/services/authentication/` → `backend/domains/authentication/`
- Move: `backend/services/projects/` → `backend/domains/projects/`
- Move: `backend/services/scans/` → `backend/domains/scans/`
- Move: `backend/services/findings/` → `backend/domains/findings/`
- Move: `backend/services/ai-analysis/` → `backend/domains/ai_analysis/`
- Move: `backend/services/notifications/` → `backend/domains/notifications/`
- Move: `backend/services/telegram/` → `backend/domains/telegram/`
- Create: `__init__.py` files for `backend/domains/` and each domain package
- Create: `backend/app/application.py`
- Create: `backend/app/middleware.py`
- Create: `backend/app/__init__.py`
- Modify: `backend/main.py`
- Modify: `backend/Dockerfile`
- Modify: `backend/shared/securehub/service_registry.py`
- Modify: domain tests and all imports found by repository-wide search

**Interfaces:**
- `backend.main:app` remains the ASGI import path used by Uvicorn.
- `backend.app.application.create_app() -> FastAPI` composes shared middleware, health/readiness endpoints, and each domain's `register_routes(app)` function.
- Domain helper imports use package-qualified imports, such as `backend.domains.scans.orchestration`.
- Shared-library imports use `backend.shared.securehub`. The image copies the complete source tree to `/app/backend`, sets `WORKDIR /app`, and imports from the repository-root package. API command: `python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000`. Backend worker commands use `python -m backend.workers.<role>` from the same working directory.

- [ ] **Step 1: Add import and composition assertions**

Extend platform integration tests to assert `backend.main:app` imports; each of the seven domains contributes its known route set exactly once (assert representative path/method pairs for authentication, projects, scans, findings, AI analysis, notifications, and Telegram); and `/health`, `/ready`, and `/api/v1/openapi-status` remain registered. Compare the public route/method set against the pre-migration snapshot.

- [ ] **Step 2: Run the focused tests and capture current failures**

Run `pytest tests/test_unified_service.py tests/test_unified_routes.py -q` and `pytest --collect-only -q` before moving modules. Record both baseline results and the total collected test count separately from migration regressions.

- [ ] **Step 3: Move domain packages and qualify imports**

Use underscore-only package names. Update internal helper imports, domain registry mappings, unit-test imports, route composition, and Docker copy paths. Convert all `securehub.*`, bare sibling-module, and dynamic-file imports to `backend.shared.securehub.*` or `backend.domains.<domain>.*` imports as appropriate. Remove `sys.path` edits and `importlib` file loading from `backend/main.py`; move composition into `backend/app/application.py` and session identity middleware into `backend/app/middleware.py`. Keep `backend/main.py` as a thin export of `backend.app.application.create_app()`. The container contract is `/app/backend/...`, `WORKDIR /app`, and API command `python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000`; test both root invocation and image-equivalent invocation.

- [ ] **Step 4: Verify route and domain behavior**

Run the platform route tests and backend unit tests from repository root. Assert externally visible paths and methods match the baseline and confirm authorization checks still run in each domain handler/service. Do not move the test tree as part of this migration.

### Task 3: Separate background worker entrypoints from HTTP composition

**Files:**
- Move: `backend/domains/scans/workers/outbox_relay.py` → `backend/workers/scans/outbox_relay.py`
- Move: `backend/domains/scans/workers/recovery.py` → `backend/workers/scans/recovery.py`
- Move: `backend/domains/scans/workers/findings_ingested.py` → `backend/workers/scans/events.py`
- Move: `backend/domains/findings/findings_consumer.py` → `backend/workers/findings/ingest_consumer.py`
- Modify: `infrastructure/local/compose.yml`
- Modify: `infrastructure/digitalocean/compose.production.yml`
- Modify: `backend/Dockerfile`
- Modify: worker unit tests and operational documentation

**Interfaces:**
- Worker commands, run from `/app`, are `python -m backend.workers.scans.outbox_relay`, `python -m backend.workers.scans.recovery`, `python -m backend.workers.scans.events`, and `python -m backend.workers.findings.ingest_consumer`.
- Domain-specific orchestration and ingestion logic remains in its owning domain package; worker modules are process entrypoints.

- [ ] **Step 1: Add worker entrypoint tests**

Add focused tests proving each worker module exposes a callable `run()` entrypoint without starting a loop or opening a connection at import time. Add an image-layout/import check using `/app` as working directory.

- [ ] **Step 2: Move worker launchers and update Compose commands**

Keep each worker as a separate Compose service/container using the same backend image as `platform`; retain its existing database/RabbitMQ dependencies, environment, health behavior, and network membership. Update both Compose files to the exact `python -m backend.workers...` commands above. Preserve independent restart, replica, and resource settings for each role.

- [ ] **Step 3: Verify independent worker imports**

Run the worker entrypoint tests and compile the backend package. Confirm importing `backend.main` does not start relay, recovery, event-consumer, ingestion, or Telegram polling loops. Verify Telegram starts and stops only through the intended FastAPI lifespan hooks, and that importing the app does not start it. Check the Uvicorn worker configuration does not accidentally multiply Telegram pollers.

### Task 4: Remove obsolete per-service API entrypoints and document ownership

**Files:**
- Remove after reference audit: `backend/domains/*/main.py` and per-domain API `Dockerfile` files
- Remove after route-ownership test replacement: `backend/services/api-gateway/`
- Modify: `backend/README.md`
- Modify: `docs/design-docs/repository-structure.md`
- Modify: `docs/design-docs/architecture-diagrams/05-logical-architecture.md` only if the final role/image deployment depiction needs clarification
- Modify: `README.md`
- Modify: `.github/workflows/04-deploy-digitalocean.yml` and deployment scripts as needed

**Interfaces:**
- One supported platform ASGI image remains: `backend/Dockerfile` running `backend.main:app`.
- The same image is used for separate backend worker containers, each with its own module command; scanner images remain separate.
- Scanner images remain independently built under `services/scanners/`.

- [ ] **Step 1: Audit every legacy entrypoint reference**

Run `rg "backend/services|api-gateway|services/.*/Dockerfile" .` and classify each match as an import, test fixture, historical document, or active deployment reference. Also audit image build, tag, push, and Compose references to prove the API and worker roles resolve to the same backend image.

- [ ] **Step 2: Remove active legacy entrypoints and update references**

Delete unused per-service API Dockerfiles and `main.py` files only after Compose, deployment workflows, scripts, tests, and developer docs point to the platform API. Remove the gateway package only after its route-ownership tests have been replaced by platform route-composition coverage. Update `backend/README.md` and repository structure docs to describe one shared Python image, its `/app/backend` layout, the Uvicorn API command, separate worker container commands, and isolated scanner images. Update the logical architecture diagram only where required to make the shared image and separate runtime roles unambiguous; logical boundaries and process lifecycles remain as specified.

- [ ] **Step 3: Run final validation**

Run the repository's backend and tooling test commands as recorded in CI, `pytest --collect-only -q`, `python -m compileall -q backend`, both Compose config checks, the deployment validation script, and `git diff --check`. Confirm no active file references removed entrypoints, the API and backend worker services use the same built/published image, all four worker commands import from that image, Telegram lifecycle is covered, and scanner image builds remain independent. Compare final test collection count and public route/method set with the recorded baseline.

