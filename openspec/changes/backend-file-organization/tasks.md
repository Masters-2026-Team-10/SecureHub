# Tasks

## 1. Dependency manifests to backend root

- [ ] 1.1 Record every reference to `backend/shared/requirements*.txt`; confirm scanner Dockerfiles use their own manifests or intentionally reuse only shared scanner code; verify no runtime/CI/contributor references remain after the move
- [ ] 1.2 Move `backend/shared/requirements.txt` → `backend/requirements.txt` and `backend/shared/requirements-dev.txt` → `backend/requirements-dev.txt`; keep `requirements-dev.txt` including `-r requirements.txt`; verify `rg "backend/shared/requirements"` returns no matches
- [ ] 1.3 Update `backend/Dockerfile`, `.github/workflows/01-backend-validation.yml`, `README.md`, `CONTRIBUTING.md` to point at `backend/requirements*.txt`; verify `pip install --dry-run -r backend/requirements-dev.txt` succeeds in Python 3.12

## 2. Domain packages and app composition

- [ ] 2.1 Create `backend/domains/` and per-domain `__init__.py` files; move `backend/services/authentication/`, `projects/`, `scans/`, `findings/`, `ai-analysis/` → `ai_analysis/`, `notifications/`, `telegram/` into `backend/domains/`; verify directory structure matches
- [ ] 2.2 Create `backend/app/application.py` with `create_app() -> FastAPI` composing shared middleware, health/readiness/contract-status endpoints, and each domain's `register_routes(app)`; create `backend/app/middleware.py` with session-to-identity middleware; create `backend/app/__init__.py`
- [ ] 2.3 Make `backend/main.py` a thin export of `backend.app.application.create_app()`; verify `backend.main:app` imports and exposes `/health`, `/ready`, `/api/v1/openapi-status`
- [ ] 2.4 Convert all `securehub.*`, bare sibling-module, and dynamic-file imports to `backend.shared.securehub.*` or `backend.domains.<domain>.*`; remove `sys.path` edits and `importlib` file loading; verify `pytest tests/test_unified_service.py tests/test_unified_routes.py -q` passes
- [ ] 2.5 Extend platform integration tests to assert each domain contributes its route set exactly once (representative path/method pairs for all seven domains); compare public route/method set against pre-migration snapshot

## 3. Worker entrypoints

- [ ] 3.1 Move `backend/domains/scans/workers/outbox_relay.py` → `backend/workers/scans/outbox_relay.py`, `recovery.py` → `backend/workers/scans/recovery.py`, `findings_ingested.py` → `backend/workers/scans/events.py`, `backend/domains/findings/findings_consumer.py` → `backend/workers/findings/ingest_consumer.py`; verify each module exposes a callable `run()` without starting a loop or opening a connection at import time
- [ ] 3.2 Update `infrastructure/local/compose.yml` and `infrastructure/digitalocean/compose.production.yml` to `python -m backend.workers...` commands; verify both Compose configs render with `docker compose config`
- [ ] 3.3 Verify importing `backend.main` does not start relay, recovery, event-consumer, ingestion, or Telegram loops; verify Telegram starts/stops only through FastAPI lifespan hooks

## 4. Remove obsolete entrypoints and document ownership

- [ ] 4.1 Audit every `backend/services`, `api-gateway`, and per-domain `Dockerfile` reference via `rg`; classify each as import, test fixture, historical document, or active deployment reference
- [ ] 4.2 Remove unused per-service API Dockerfiles and `main.py` files after Compose, deployment workflows, scripts, tests, and docs point to the platform API; remove `backend/services/api-gateway/` only after route-ownership tests are replaced by platform route-composition coverage
- [ ] 4.3 Update `backend/README.md`, `docs/design-docs/repository-structure.md`, `README.md`, `.github/workflows/04-deploy-digitalocean.yml` and deployment scripts; verify final validation: `pytest --collect-only -q`, `python -m compileall -q backend`, both Compose config checks, deployment validation script, `git diff --check`
