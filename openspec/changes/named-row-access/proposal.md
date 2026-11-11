# Proposal

## Why

Query results are consumed by integer position, so a SELECT's column order and the `row[N]` indices that read it are two contracts that nothing links. Reordering a column list silently reassigns every downstream index: in `backend/domains/findings/findings_service.py`, `row[4]` means `title` only because of where `title` happens to sit in a string 10 lines away.

No test catches this class of defect. The unit fakes return bare positional tuples that carry no column names, so they assert nothing about the SELECT list, and no pytest run ever touches a real PostgreSQL.

## What Changes

- `backend/shared/securehub/database.py` sets a psycopg row factory on `connect()`, so rows arrive name-keyed instead of position-keyed.
- All 121 `fetchone()`/`fetchall()` sites across 15 backend files convert from `row[N]` to named access, in one change.
- Currently unaliased SELECT columns gain explicit SQL aliases (`select count(*) as total`), which is required for named access and puts the column name where the reader can see it.
- Test fakes return name-keyed rows instead of positional tuples.
- A guard prevents positional row access from reappearing in query result handling.
- No new dependency. No change to any API response shape, status code, or SQL statement's semantics.

Explicitly **not** changing: the lease/outbox SQL that depends on `FOR UPDATE` (17 sites), `FOR UPDATE ... SKIP LOCKED` (7), `RETURNING` (14), and `ON CONFLICT DO NOTHING` (11). The SQL text is preserved; only how rows are read changes.

## Capabilities

### New Capabilities

None. This is a behavior-preserving refactor: every endpoint returns exactly what it returns today. No requirement about observable system behavior changes, so no spec is created or modified.

### Modified Capabilities

None. No existing specs (`openspec list --specs` returns empty) and no spec-level behavior change.

Per `openspec validate`, this change sets `skip_specs: true` in `.openspec.yaml` rather than inventing a requirement to satisfy validation.

## Impact

| Area | Effect |
| --- | --- |
| `backend/shared/securehub/database.py` | 26-line boundary gains a `row_factory`; the single highest-leverage edit in the change |
| `backend/domains/*/*.py` (12 files) | 217 positional reads and 137 index-keyed dict builds rewritten to named access |
| `backend/shared/securehub/security.py`, `validation.py` | Membership/actor lookups use the same row shape; `security.py` has 8 positional reads |
| `tests/unit/*` | `FakeCursor`/`FakeConnection` rows become dicts (or named tuples); assertions on captured SQL text mostly survive |
| PostgreSQL | None. No schema change, no migration. Migrations are tracked separately in #55 |
| Dependencies | None added. `psycopg[binary]` 3.2 pin already supports `row_factory` |
| Runtime | Row materialisation shifts from tuple indexing to mapping lookup; negligible at these row sizes, and one aggregate query per dashboard rather than per row |
| Other branches | None. The user confirmed no concurrent work on any of this, which is why all 15 files land in one change |

Related issues: supersedes #40 (closed) alongside #55 for Alembic. SQL moving out of route handlers (`projects/routes.py` holds 27 `execute()` calls) is out of scope here and worth its own change.
