# Proposal

## Why

SecureHub's backend is split across per-service API containers and service-shaped folders under `backend/services/`, with dependency manifests buried in `backend/shared/`. Consolidating into one Python backend image with importable domain packages reduces deployment surface while keeping worker roles separate and API contracts unchanged.

## What Changes

- Move `backend/shared/requirements.txt` and `requirements-dev.txt` to `backend/`.
- Convert `backend/services/*/` folders into importable `backend/domains/*/` packages with `__init__.py` files.
- Create `backend/app/application.py` and `backend/app/middleware.py` for app composition and session-to-identity middleware.
- Make `backend/main.py` a thin export of `backend.app.application.create_app()`.
- Move worker entrypoints to `backend/workers/` (outbox relay, recovery, events, findings ingest).
- Remove obsolete per-service API entrypoints and Dockerfiles after references are audited.
- Update Dockerfile, CI workflows, README, CONTRIBUTING, and repository structure docs.

## Capabilities

### New Capabilities

- None. This is a structural reorganization; no system behavior changes.

### Modified Capabilities

- None. API contracts, routes, schemas, authorization, and environment variable names stay unchanged.

## Impact

- `backend/` — new `domains/`, `app/`, and `workers/` layout; relocated dependency manifests
- `infrastructure/compose.yml` and overlays — worker commands updated to `python -m backend.workers...`
- `.github/workflows/01-backend-validation.yml` — compile/test targets for the new layout
- `README.md`, `CONTRIBUTING.md`, `backend/README.md`, `docs/design-docs/repository-structure.md` — document the canonical backend layout
