# Phase 1 test evidence

Results of the tests run by hand on a local stack, plus copies of CI job logs that GitHub keeps only for 90 days. Each folder holds the raw output of one test type; the scripts that produced it are in `tests/`. Passwords and session tokens are redacted.

| Folder | Test | Run | Script | Files |
|---|---|---|---|---|
| `unit-backend/` | Backend unit tests (pytest) | Local, 12 Dec 2026, commit `ed26a4d` | `tests/unit/` | `junit-backend.xml`, `coverage.xml`, `pytest-output.txt`, `coverage-html/index.html` |
| `unit-frontend/` | Frontend unit tests (Vitest) | Local, 12 Dec 2026, commit `ed26a4d` | `frontend/web/tests/unit/` | `junit-frontend.xml`, `vitest-output.txt`, `coverage-html/index.html` |
| `integration/`, `compose-up.log` | Migrations on an empty PostgreSQL 16; full stack start | Local, 12 Dec 2026, commit `ed26a4d` | `backend/alembic/versions/`, `infrastructure/compose.yml` | `alembic-migrations.log`, `compose-up.log` |
| `e2e/` | Acceptance test and Playwright browser tests | Local, 12 Dec 2026, commit `ed26a4d` | `tests/acceptance/run.sh`, `frontend/web/tests/e2e/` | `acceptance-run.log`, `playwright-html-report/index.html`, `playwright-output.txt` |
| `e2e/acceptance-run-per-check.log` | Acceptance test with one line per check | Local, 17 Dec 2026, stack built from commit `f68dcd7` | `tests/acceptance/run.sh` (per-check output) | `acceptance-run-per-check.log` |
| `load-stress/` | k6 load (50 users) and stress (up to 300 users) | Local, 12 Dec 2026, commit `ed26a4d` | `tests/load/securehub.js` | `k6-*-report.html`, `k6-*-summary.json`, `k6-*-output.txt`, `docker-stats-*.txt` |
| `dast/` | DAST of SecureHub: ZAP baseline and signed-in API scan | Local, 17 Dec 2026, commit `f68dcd7` | `tests/dast/run-dast.sh`; the exact scripts of that run are in `dast/scripts-used/` | `*-report.html`, `*-report.json`, `*-console.txt`, `openapi-authscan.json` |
| `sast/` | Semgrep (Stage 5) and Trivy SCA and IaC (Stage 4) | CI, master, commit `f68dcd7` | `.github/workflows/01-ci.yml` | `semgrep-stage5-job-log.txt`, `trivy-stage4-job-log.txt` |
| `sast/semgrep-ci-*` | An earlier Semgrep CI run log and the Semgrep CI run list exported for the report | CI, before 12 Dec 2026 | `semgrep ci` | `semgrep-ci-run-47744966019.log`, `semgrep-ci-last-100-runs.json` |
| `sast/trivy-misconfig-*` | IaC scan without exceptions, gate run, seeded misconfiguration | Local, 12 Dec 2026 | `trivy config` with and without `.trivyignore.yaml` | `trivy-misconfig-all.json`, `-gate.txt`, `-seeded.txt` |
| `image-scan/` | Trivy scan of each container image before push | CI, workflow 04, commit `1b9b64c` | `.github/workflows/04-release.yml` | `build-<image>-job-log.txt` |
| `screenshots/` | Screenshots used in the report and slides: coverage reports, k6 and ZAP reports, Playwright report, and the evidence figures (test script, CI job, job log) | 12–17 Dec 2026 | — | `*.png` |
| `kubernetes/` | Read-only root filesystem for PostgreSQL and RabbitMQ on a local cluster | Local, 12 Dec 2026 | `tests/kubernetes/read-only-rootfs.sh` | `read-only-rootfs-k8s-test.log` |

Open the HTML reports directly in a browser.
