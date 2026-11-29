# Tasks

## 1. Unified platform API entrypoint

- [ ] 1.1 Create `backend/main.py`, `backend/app/application.py`, `backend/app/middleware.py`, and `__init__.py` files; verify all files exist and import cleanly
- [ ] 1.2 Implement `create_app()` composing domain route registrars plus health, readiness, and contract-status endpoints; verify `backend.main:app` imports and exposes `/health`, `/ready`, `/api/v1/openapi-status`
- [ ] 1.3 Ensure API import/startup does not start outbox relay, recovery, event-consumer, findings-ingest, or Telegram loops; verify by importing `backend.main` and confirming no worker loop is running

## 2. Dependency manifests and domain packages

- [ ] 2.1 Move `backend/shared/requirements.txt` → `backend/requirements.txt` and `backend/shared/requirements-dev.txt` → `backend/requirements-dev.txt`; verify `rg "backend/shared/requirements"` returns no runtime, CI, or contributor references
- [ ] 2.2 Update `backend/Dockerfile`, `.github/workflows/01-backend-validation.yml`, `README.md`, `CONTRIBUTING.md` to point at the new manifest paths; verify `pip install --dry-run -r backend/requirements-dev.txt` succeeds
- [ ] 2.3 Convert `backend/services/authentication/`, `projects/`, `scans/`, `findings/`, `ai-analysis/`, `notifications/`, `telegram/` into `backend/domains/*/` importable packages with `__init__.py` files; verify domain helper imports use `backend.domains.<domain>.*`
- [ ] 2.4 Convert all `securehub.*`, bare sibling-module, and dynamic-file imports to `backend.shared.securehub.*` or `backend.domains.<domain>.*`; remove `sys.path` edits and `importlib` file loading; verify `pytest tests/test_unified_service.py tests/test_unified_routes.py -q` passes

## 3. Worker entrypoints

- [ ] 3.1 Move `backend/domains/scans/workers/outbox_relay.py` → `backend/workers/scans/outbox_relay.py`, `recovery.py` → `backend/workers/scans/recovery.py`, `findings_ingested.py` → `backend/workers/scans/events.py`, and `backend/domains/findings/findings_consumer.py` → `backend/workers/findings/ingest_consumer.py`; verify each module exposes a callable `run()` entrypoint without starting a loop or opening a connection at import time
- [ ] 3.2 Update `infrastructure/local/compose.yml` and `infrastructure/digitalocean/compose.production.yml` to `python -m backend.workers...` commands; verify both Compose configs render with `docker compose config`
- [ ] 3.3 Verify importing `backend.main` does not start relay, recovery, event-consumer, ingestion, or Telegram loops; verify Telegram starts/stops only through FastAPI lifespan hooks

## 4. Remove obsolete entrypoints and document ownership

- [ ] 4.1 Audit every legacy `backend/services`, `api-gateway`, and per-domain `Dockerfile` reference; classify each as import, test fixture, historical document, or active deployment reference
- [ ] 4.2 Remove unused per-service API Dockerfiles and `main.py` files after Compose, deployment workflows, scripts, tests, and docs point to the platform API; verify `rg "backend/services|api-gateway|services/.*/Dockerfile"` returns only historical references
- [ ] 4.3 Update `backend/README.md`, `docs/design-docs/repository-structure.md`, `README.md`, and deployment workflows/scripts to describe one shared Python image; verify final validation: `pytest --collect-only -q`, `python -m compileall -q backend`, both Compose config checks, deployment validation script, `git diff --check`

## Workflow follow-up

- Run `~/.local/bin/graphify update .` after documentation and code changes to keep the knowledge graph current.
- Archive the change after the project's review requirements are satisfied.
