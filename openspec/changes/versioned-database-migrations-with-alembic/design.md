# Design

## Context

See `proposal.md — Why` for the motivation. The constraints that shape the approach:

- The database boundary is `backend/shared/securehub/database.py`, which opens a `psycopg` (sync, v3) connection from `DATABASE_URL`. No SQLAlchemy, no MetaData, no ORM anywhere in the codebase.
- 20 numbered SQL files exist in `backend/database/migrations/`. They are applied by three separate mechanisms today: `initdb.d` bind mount (local), a bare `psql` loop (production `migrate` service), and a launcher script loop (`securehub.ps1` / `securehub`).
- The numbering has collided: both `019_cognito_identity.sql` and `019_scan_profile_origin.sql` exist. Git log shows `019_cognito_identity` was added earlier (commit `0465735`).
- The Dockerfile uses `python:3.12.5-slim`; the production `migrate` service today uses `postgres:16.4-alpine` solely to get `psql`. Alembic eliminates that second image.
- The sibling `named-row-access` change explicitly deferred its real-PostgreSQL test harness to this issue (tasks 1.3 and 1.4 in its tasks.md).

## Goals / Non-Goals

**Goals:**

- One mechanism for schema migration everywhere (dev, CI, production).
- A versioned chain where every applied revision is recorded, so a developer pulling `master` with an existing volume learns what has not been applied.
- The 20 existing SQL files are preserved as content (each becomes an Alembic revision body) while the files themselves are deleted.
- CI validates that `alembic upgrade head` succeeds on a fresh database and that no revision is pending.

**Non-Goals:**

- SQLAlchemy Core models or ORM entities. This change adds no `MetaData`, no `Table`, no `Column` definitions.
- Autogenerate (`alembic revision --autogenerate`). Without a `MetaData` source, autogenerate has no target to diff against; it is deferred to a future change that may introduce SA Core.
- `downgrade()` implementations. The existing SQL files have no rollback paths. All `downgrade()` methods raise `NotImplementedError`; this is documented as a deliberate non-goal, not an omission.
- Running `alembic stamp head` on existing databases as part of this change. That is a one-time operator step documented in the PR and README; automating it carries risk of incorrect stamping on partially-migrated databases.

## Decisions

### D1 — `op.execute()` with raw SQL, not autogenerate

Alembic supports two migration authoring modes. Autogenerate requires a SQLAlchemy `MetaData` object reflecting the full schema (29 tables as of today); introducing that for 20 tables solely to enable autogenerate is a larger investment than this change warrants. `op.execute()` lets the existing SQL files port verbatim, adds only `alembic` to `requirements.txt`, and leaves the door open for a future SA Core introduction.

Rejected: `MetaData`-backed autogenerate (no SA in codebase; large blast radius; belongs in its own change).

### D2 — 21-revision chain, not a single baseline revision

Converting each SQL file to its own Alembic revision preserves the full schema history in the revision chain itself. A single fat baseline revision would work but loses the per-change granularity that makes `alembic history` useful.

The 019 collision is resolved structurally: `019_cognito_identity` becomes revision `0020` (it was committed first), `019_scan_profile_origin` becomes revision `0021`. Both are independent so the ordering is arbitrary, but git history determines it and the choice is recorded here.

Rejected: single baseline revision (works, but discards history without benefit).

### D3 — Revision IDs as 4-digit zero-padded strings, not Alembic's default hash IDs

Alembic's default revision IDs are random hex hashes (e.g. `a1b2c3d4e5f6`). Using `0001`–`0021` as the revision IDs:
- Makes `alembic history` output readable without cross-referencing filenames.
- Keeps the correspondence between old filenames and new revision files obvious.
- Future revisions continue the sequence (0022, 0023, …), which is a weaker uniqueness guarantee than hashes but sufficient for a single-database project.

Alembic does not enforce unique revision IDs beyond checking for collisions at upgrade time; a future collision is a CI failure, not a silent bug.

Rejected: default hash IDs (opaque, harder to audit in history output).

### D4 — `alembic.ini` and `alembic/` in `backend/`

The Alembic configuration and version directory live at `backend/alembic.ini` and `backend/alembic/`. The `alembic` CLI is then invoked from `backend/` with no `-c` flag, which is the path of least friction in both Compose services and CI. The Dockerfile's `COPY backend ./backend` already covers this tree.

Alternative considered: `backend/database/alembic.ini` (colocates DB artifacts). Rejected because every `alembic` invocation from outside `backend/database/` would need `-c backend/database/alembic.ini`, adding friction to the `migrate` service command and the CI step.

### D5 — `migrate` service uses the platform image, not `postgres:16.4-alpine`

The platform image already has Python and `psycopg`; adding `alembic` to `requirements.txt` makes it capable of running migrations. Using the same image in both `migrate` and `platform` services removes the second pull (the `postgres:16.4-alpine` image kept solely for `psql`) and aligns local and production compose stacks.

The `migrate` service runs:
```
python -m alembic -c /app/backend/alembic.ini upgrade head
```
or equivalently, with `WORKDIR /app/backend`:
```
alembic upgrade head
```

It exits 0 on success, non-zero on failure. `depends_on: migrate: condition: service_completed_successfully` (already the pattern in the production compose) ensures application services only start after a clean migration run.

### D6 — `env.py` reads `DATABASE_URL` directly, no `get_settings()`

`alembic/env.py` connects using `os.environ["DATABASE_URL"]` with psycopg's sync URL form. This matches the existing `database.py` pattern and means `env.py` has no import path dependency on the full application stack. The URL is the same `DATABASE_URL` env var already required everywhere.

The psycopg URL scheme for Alembic: `postgresql+psycopg://...` (psycopg 3 async uses `postgresql+psycopg_async`, but sync is correct here and matches the existing driver).

### D7 — Legacy SQL files deleted after conversion, no `legacy/` subfolder

Once the 21 Alembic revisions are written and verified, the original SQL files in `backend/database/migrations/` are deleted. The revision chain is the authoritative schema history; keeping two parallel representations invites divergence. The git history preserves the originals for anyone who needs them.

The `initdb.d` bind mount references (`infrastructure/local/compose.yml:23`) and all three launcher script migration loops are removed in the same change.

## Risks / Trade-offs

- [Existing databases not stamped before first `alembic upgrade head`] → Alembic will attempt to run all 21 revisions, which are `IF NOT EXISTS`-safe for `CREATE` statements but will fail on the `ALTER TABLE` and `UPDATE` statements that assume objects already exist. The PR description and README must clearly instruct operators to run `alembic stamp head` before the first deploy. This is the highest-risk step in the change.
- [4-digit sequential IDs collide on a team that creates migrations concurrently] → For this project (single-team, single-database, sequential branching), a collision is a CI failure caught before merge. If the team grows, switching to hash IDs in new revisions is a future option; the existing IDs are unaffected.
- [psycopg URL scheme `postgresql+psycopg://` vs `postgresql://`] → Alembic uses SQLAlchemy's engine factory internally even in `op.execute()` mode; the URL dialect prefix must match the installed driver. `psycopg[binary]==3.2.1` requires `postgresql+psycopg`. The `env.py` must rewrite or accept only that prefix.
- [Launcher script removal leaves developers who run migrations manually without a path] → `alembic upgrade head` from `backend/` replaces the script loop. The README and `securehub help` output should document this.
- [`namedtuple_row` duplicate-name `DataError` test (named-row-access task 1.4) needs a real Postgres] → The CI Postgres service container introduced here is the harness that test expects. The two changes must not both land in CI simultaneously before the harness exists; this change should land first or in the same batch.

## Migration Plan

### For CI (automated, no operator action needed)

1. `alembic upgrade head` runs against a fresh Postgres service container on every PR. This validates the full revision chain from scratch.
2. `alembic current` and `alembic heads` run after upgrade to assert the database is at head with no pending revisions (guards against a future branch that adds a SQL file without a revision).

### For existing developer volumes (one-time, documented in README)

```
# From backend/ with DATABASE_URL set:
alembic stamp head
```

This writes the current head revision to `alembic_version` without running any SQL. Run once per existing volume. After this, `alembic upgrade head` is a no-op until a new revision is added.

### For production (first deploy, documented in PR)

Same as developer volumes: run `alembic stamp head` as a one-time step before switching the `migrate` service to use the new image. The PR will include explicit deployment instructions.

### Rollback

No automated downgrade. If a migration revision is broken, fix it forward with a corrective revision. The `downgrade()` raising `NotImplementedError` makes this policy explicit and prevents accidental rollback attempts.

## Open Questions

None. All decisions needed to write the task breakdown are resolved above.
