# Proposal

## Why

The backend source layout, schemas, test ownership, documentation, and CI need to finish aligning with the unified platform API and separate worker roles described in `docs/design-docs/architecture-diagrams/05-logical-architecture.md`. Domain modules now live in `backend/domains`, shared primitives in `backend/shared`, and worker roles in `backend/workers`, but schemas, import conventions, routing, docs, and CI targets still trail the migration.

## What Changes

- Establish a single backend import and test convention (repository-root package imports, no per-test `sys.path` edits).
- Move HTTP request schemas from `backend/shared/securehub/models.py` into owning domain packages under `backend/domains/*/schemas.py`.
- Finish the routing helper (`add_session_header`) with typed identity-header precedence and bearer fallback behavior.
- Align documentation (README, CONTRIBUTING, backend/README, repository-structure) and CI (backend validation workflow) with the canonical `backend/domains`, `backend/shared`, `backend/app`, `backend/workers` layout.
- Verify the unified migration: compile all Python source roots, run unit tests, validate Compose/deployment configuration, refresh the graph.

## Capabilities

### New Capabilities

- None. This is an alignment change; no system behavior changes.

### Modified Capabilities

- None. API routes, serialized field names, environment names, authorization behavior, and deployment behavior are preserved.

## Impact

- `backend/domains/*/schemas.py` — new domain-local schema modules
- `backend/shared/securehub/models.py` — removed after imports are migrated
- `backend/shared/securehub/routing.py` — finished routing helper with typed `add_session_header`
- `tests/conftest.py`, `tests/unit/*.py` — import convention and routing/schema tests
- `.github/workflows/01-backend-validation.yml` — updated compile targets
- `README.md`, `CONTRIBUTING.md`, `backend/README.md`, `docs/design-docs/repository-structure.md` — aligned documentation
