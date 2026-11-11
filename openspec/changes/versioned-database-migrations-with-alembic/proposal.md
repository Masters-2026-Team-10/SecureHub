# Proposal

## Why

There is no record of which schema migrations have run against any database. The two delivery paths apply migrations in fundamentally different ways — local dev uses a Postgres `initdb.d` bind mount that fires only on an empty volume, production replays all 20 SQL files via a bare `psql` loop on every deploy, and the developer launcher scripts add a third mechanism. A numbering collision (`019_cognito_identity.sql` and `019_scan_profile_origin.sql` both exist) went unnoticed, the production path re-runs `ALTER TABLE` and `CREATE INDEX` statements that were never written to be safe on a live schema, and a developer who pulls `master` with an existing volume keeps the old schema silently. Alembic closes all of these gaps with a single mechanism: a versioned revision chain, an `alembic_version` table, and one `alembic upgrade head` command everywhere.

## What Changes

- `alembic` added to `backend/requirements.txt`.
- `backend/alembic.ini`, `backend/alembic/env.py`, and `backend/alembic/script.py.mako` introduced. `env.py` reads `DATABASE_URL` from the environment, matching the existing `database.py` pattern. No SQLAlchemy models or `MetaData`; migrations use `op.execute()` with raw SQL.
- 20 existing SQL files converted to 21 Alembic revision files under `backend/alembic/versions/` (the 019 numbering collision resolved by assigning `0020` to `019_cognito_identity` and `0021` to `019_scan_profile_origin`, preserving their git-history order). Each revision wraps its original SQL verbatim in `upgrade()`; `downgrade()` raises `NotImplementedError` throughout — rollback is a documented non-goal for this project.
- Original SQL files in `backend/database/migrations/` deleted after conversion; the Alembic revision chain becomes the sole authoritative schema history.
- Local `infrastructure/local/compose.yml`: `initdb.d` bind mount removed; a `migrate` service added that runs `alembic upgrade head` using the platform image before any application service starts.
- Production `infrastructure/digitalocean/compose.production.yml`: existing `migrate` service replaced — the `postgres:16.4-alpine` image and the `psql` loop are replaced with the platform image running `alembic upgrade head`.
- Developer launcher `scripts/local_setup/securehub` and `scripts/local_setup/securehub.ps1`: the per-file `psql` migration loop removed; migration is now exclusively the responsibility of the `migrate` Compose service.
- New CI job in `.github/workflows/01-backend-validation.yml` (or a companion file): spins up a `postgres:16.4-alpine` service container, runs `alembic upgrade head` from scratch, then runs `alembic current` and `alembic heads` to assert the database is at head with no pending revisions. This is the real-PostgreSQL test harness that the `named-row-access` sibling change (issue #54) explicitly deferred to this issue.
- Existing databases (production, developer volumes): `alembic stamp head` marks the current revision as applied without replaying any SQL. This step is documented in the README and the PR description; it is a one-time operator action on first deploy.

## Capabilities

### New Capabilities

None. No new user-visible or API-visible behavior is introduced.

### Modified Capabilities

None. No existing spec-level behavior changes; this is a pure infrastructure and tooling change.

> `skip_specs: true` is set in `.openspec.yaml` — no requirement changes, no spec delta needed.

## Impact

| Area | Effect |
| --- | --- |
| `backend/requirements.txt` | `alembic==1.20.1` pinned and added |
| `backend/alembic.ini` | New; names `backend/alembic/` as the script location, `DATABASE_URL` as the connection source |
| `backend/alembic/env.py` | New; reads `DATABASE_URL`, uses `psycopg` (sync) driver, no SQLAlchemy MetaData |
| `backend/alembic/versions/` | 21 new `.py` revision files (0001–0021); each wraps one original SQL file verbatim |
| `backend/database/migrations/*.sql` | Deleted after conversion (20 files removed) |
| `infrastructure/local/compose.yml` | `initdb.d` bind mount removed; `migrate` service added (platform image, `alembic upgrade head`) |
| `infrastructure/digitalocean/compose.production.yml` | `migrate` service image changed from `postgres:16.4-alpine` to platform image; command changed from `psql` loop to `alembic upgrade head` |
| `scripts/local_setup/securehub` | `Invoke-Migrations` / migration loop removed |
| `scripts/local_setup/securehub.ps1` | `Invoke-Migrations` function and its call site removed |
| `.github/workflows/01-backend-validation.yml` | New step (or companion workflow): Postgres service container + `alembic upgrade head` + `alembic current` / `alembic heads` |
| `backend/requirements-dev.txt` | No change; `alembic` is a runtime dependency, not dev-only |
| PostgreSQL schema | Unchanged on existing databases (stamp only); identical result to current SQL files on fresh databases |
| `named-row-access` sibling change | The CI Postgres harness introduced here is the seed the sibling's tasks 1.3 and 1.4 require |
