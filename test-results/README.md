# Test results

Recorded results of the tests, one folder per phase. Inside a phase the folders follow the test folders:

| Results | Tests |
|---|---|
| `unit/backend/`, `unit/frontend/` | `tests/unit/`, `frontend/web/tests/unit/` |
| `integration/` | `tests/integration/`, Alembic migrations and the Compose stack start |
| `e2e/` | `tests/acceptance/`, `frontend/web/tests/e2e/` |
| `prod-validation/` | `tests/prod-validation/`, `frontend/web/tests/prod-validation/` |
| `load/` | `tests/load/` |
| `dast/` | `tests/dast/` |
| `kubernetes/` | `tests/kubernetes/` |
| `sast/`, `image-scan/` | CI Stages 4 and 5, workflow 04 image scan (copies of the job logs) |
| `screenshots/` | figures of the reports above |

Each phase folder has a README with the run dates, commits and results. Playwright's own scratch output in `frontend/web/test-results/` is not kept.
