# Integration tests

Tests against a real PostgreSQL, instead of the in-memory doubles of `tests/unit`.

| Script | Covers | Runs |
|---|---|---|
| `alembic-migrations.sh` | Applies every Alembic migration to an empty PostgreSQL and checks the database ends at head with no pending revision | CI Stage 3 (PostgreSQL 16.4 service) |

Run it against any empty database:

```sh
DATABASE_URL=postgresql+psycopg://securehub:<password>@localhost/securehub tests/integration/alembic-migrations.sh
```

The full stack start (`infrastructure/compose.yml`, all services healthy) is checked in Stage 7 before the acceptance test.

## Planned: API tests with testcontainers

API tests that run the platform API against a real PostgreSQL started by testcontainers. They are meant to run in CI next to `pytest -q tests/unit`.

| File | Covers |
|---|---|
| `conftest.py` | PostgreSQL container, Alembic upgrade to head, API client, a signed-in Owner, Editor and Viewer |
| `test_auth_api.py` | sign-in session, sign-out, session expiry |
| `test_projects_api.py` | create, rename, delete, membership |
| `test_scans_api.py` | scan profiles, run now, scan status |
| `test_findings_api.py` | list, filter, triage, comments, export |
| `test_rbac_api.py` | the Owner/Editor/Viewer matrix and project isolation, through the API |
| `test_rate_limit_csrf_ssrf.py` | rate limit, CSRF token, SSRF guard on scan targets |
| `test_worker_message_flow.py` | a scan job published and its result consumed |

Before adding them:

- Add `testcontainers` to the test requirements in a separate pull request.
- Check each file against `tests/unit` (`test_role_access_matrix.py`, `test_csrf_protection.py`, `test_api_rate_limit.py`, `test_api_protection.py`) and `tests/acceptance/run.sh`, and keep only what a real database adds.
- Add a CI step to workflow 01 in Stage 3, which already starts PostgreSQL for the migrations.
