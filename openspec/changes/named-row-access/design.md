# Design

## Context

See `proposal.md` for motivation. The constraints that shape the approach:

- The database boundary is `backend/shared/securehub/database.py` — 26 lines, exposing `connect()` and a `transaction()` context manager. Every one of the 15 affected files imports `connect` from here (13 import sites), so a factory set at `connect()` reaches all of them.
- The driver is `psycopg[binary]==3.2.1` (sync). `row_factory` is already a parameter of both `psycopg.connect()` and `Cursor.__init__`; verified against the locally installed psycopg 3.3.6, still to be confirmed against the pinned 3.2.1.
- The concurrency-critical SQL must not move. `scans/orchestration.py` drives the scan lease/outbox state machine with `FOR UPDATE OF j,s SKIP LOCKED` and `ON CONFLICT DO NOTHING` on deduplication keys.
- Two name shapes coexist: PostgreSQL columns are `snake_case`, API responses are `camelCase`. The index-keyed dict build is where that conversion happens, and it cannot be removed by a row factory.
- No test executes SQL. `FakeCursor` returns hand-ordered positional tuples; `tests/acceptance/run.sh` is curl plus grep over HTTP.
- The user confirmed no concurrent work touches any of these files, which is what makes a single change across 15 files acceptable.

## Goals / Non-Goals

**Goals:**

- A query's column list is the only place a result's shape is defined.
- Forgetting to name a column fails loudly rather than returning the wrong value.
- Behaviour is identical at every endpoint: same payloads, same status codes, same SQL semantics.
- The conversion is revertible per file, so a large diff does not become a large blast radius.

**Non-Goals:**

- No repository layer, no session, no unit of work, no entity model.
- No relocation of SQL from routes into services (`projects/routes.py`'s 27 `execute()` calls stay where they are).
- No schema change and no migration tooling: that is #55.
- No async driver.

## Decisions

### D1 — `namedtuple_row`, not `dict_row`

Both give named access. The choice is decided by how each handles a duplicate column name, which this codebase produces today.

```
  dict_row:       dict(zip(names, values))
                  select (…count(*)), (…count(*)), (…count(*))   ->  one key, last wins
                                                       ^^^^^^^^ silent wrong data

  namedtuple_row: namedtuple("Row", names)
                  same query  ->  DataError: Encountered duplicate field name: 'count'
                                                       ^^^^^^^^^ the driver refuses
```

`findings_service.governance()` projects five unaliased `count` sub-selects and `project_insights()` projects three. Under `dict_row` those queries would keep running and return a single collapsed value — converting this codebase to `dict_row` would introduce a defect while appearing to remove one. `namedtuple_row` makes the aliasing step in D2 structurally enforced.

It also keeps positional access working (`row[0]` is still valid on a `Row`), which satisfies the revertibility goal in D4.

Rejected: `dict_row` (silent collapse); `scalar_row`/`args_row`/`kwargs_row`/`class_row` (do not address the mapping sites, or require a class per query); `typing.cast`-style typing tricks (no runtime effect, the bug stays).

### D2 — Alias every projected column, aggregates included

Named access is only as honest as the names PostgreSQL reports. `select count(*)` reports `count`; `select coalesce(r.name, s.target)` reports `coalesce`. psycopg mangles an invalid name into something usable-but-ugly (`?column?` becomes `f_column_`, `count(*)` becomes `count___`) and mangled-but-unique names do **not** raise, so mangling is the residual hole that aliases must close by convention.

Every projection names each column explicitly at the SQL site:

```
  "select count(*) as total,"
  "count(*) filter (where review_state = 'NEEDS_REVIEW') as needs_review,"
  "… as high_priority, … as mean_time_to_remediate_hours"
```

Aggregate aliases follow the consuming field (`needsReview` <- `needs_review`) so the dict build becomes a rename, not a lookup by memory.

### D3 — Keep the SQL, keep psycopg, change only the row shape

SQLAlchemy Core was considered and rejected for this change. Core would also give named access, but it needs `MetaData` for 29 tables, splits querying across two styles (SQL strings plus Core constructs) until every site is converted, and the schema-as-code payoff belongs to #55 where autogenerate is the reason to want it. The ORM was rejected outright: an identity map over a lease engine built on `FOR UPDATE … SKIP LOCKED` replaces working code with code that fights the session.

### D4 — One change, per-file commits, largest files first

All 15 files convert in this change, but each file lands as its own commit alongside the test fakes it invalidates, ordered by positional-read count: `ai_service.py` (74), `telegram_service.py` (73), `findings_service.py` (51), `projects/routes.py` (49), `orchestration.py` (25), then the tail. Because `Row` supports both access styles, any single commit is revertible without breaking its neighbours, so a bisectable history survives the large diff.

### D5 — Guard the convention with a repository-style check

`scripts/` already holds `validate-skills.sh` and `validate-engineering-standards.sh`, so a CI check in the same idiom fits. It rejects a numeric subscript applied to the result of `fetchone()`/`fetchall()` and flags a projected column that reaches the mapping code with a mangled name. Static analysis cannot fully express "this variable is a row", so the check is a lint, not a proof: `namedtuple_row` raising on duplicates remains the real enforcement.

## Risks / Trade-offs

- [`dict_row` intuition may pull a later change back to dicts] → Record D1 here and in the commit message; a dict-returning helper added to `database.py` would reintroduce silent collapse.
- [Mangled-but-unique names (`f_column_`) pass silently] → D2 aliasing plus the D5 check; `namedtuple_row` alone only guarantees duplicates fail.
- [Pinned psycopg 3.2.1 may lack `row_factory` on `connect()`] → Confirm in the first task before touching any service; if absent, set `cursor.row_factory` inside `transaction()`/`connect()`'s returned connection instead of passing it to `connect()`.
- [137 mapping sites rewritten by hand invites a typo that maps one field to a sibling] → Each converted query asserts every projected key in its unit test, replacing today's 2-of-10 field coverage; the fake's names must match the SQL aliases, which is the check that positional tuples never provided.
- [`Row` classes are created per result shape behind an `lru_cache(512)`] → ~150 distinct queries here is well inside the cache; revisit if query count grows an order of magnitude.
- [Large single diff slows review] → Accepted deliberately: the user confirmed no competing branches, and per-file commits keep it bisectable.
- [Behaviour drift in `json`/`jsonb` columns] → None expected; those already arrive converted to Python objects independent of the row factory, and the mapping sites keep passing them through unchanged.

## Migration Plan

No schema change, no data migration, no deployment step. Ship and revert like any code change.

1. Confirm `row_factory` on the pinned psycopg; set the factory in `database.py`; run the suite — positional reads still pass, so this alone is green.
2. Convert file-by-file per D4, aliasing projections as each file lands.
3. Add the D5 check and run it over the whole backend to catch anything missed.
4. Rollback is `git revert` of any file's commit; mixed named/positional state is a supported intermediate because `Row` keeps both access styles.

## Open Questions

- Whether this change also adds the first real-PostgreSQL pytest (an `upgrade head`-style smoke against a disposable container would validate aliases end to end). It is deferrable because #55 will need that harness anyway and no behaviour here changes.
- Whether `security.py`'s actor/membership lookups should return typed values rather than `Row` objects, since they cross module boundaries as `tuple[Any, str]`. Behaviour is unaffected either way.
