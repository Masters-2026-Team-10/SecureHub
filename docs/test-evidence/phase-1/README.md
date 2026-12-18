# Phase 1 test evidence

Latest result of each test type: the tests run by hand on a local stack, plus copies of CI job logs that GitHub keeps only for 90 days. Only the latest run is kept; a new run replaces the files. Each folder holds the raw output of one test type; the scripts that produced it are in `tests/`. Passwords, session tokens and local paths are redacted.

Local runs: 18 Dec 2026, master `f68dcd7` with the Vite 6.4.6 security update, in a clean worktree. The full stack ran as its own Docker Compose project (`sh-ev`), so no developer data was used.

| Folder | Test | Run | Script | Files | Result |
|---|---|---|---|---|---|
| `unit-backend/` | Backend unit tests (pytest, pytest-cov) | Local | `tests/unit/` | `junit-backend.xml`, `coverage.xml`, `pytest-output.txt`, `coverage-html/index.html` | 481 passed, 0 failed; line coverage 59% |
| `unit-frontend/` | Frontend unit tests (Vitest, v8 coverage) | Local | `frontend/web/tests/unit/` | `junit-frontend.xml`, `vitest-output.txt`, `coverage-html/index.html` | 201 passed, 0 failed; lines 77.3%, branches 69.4% |
| `integration/`, `compose-up.log` | Migrations on an empty PostgreSQL 16.4; full stack start | Local | `backend/alembic/versions/`, `infrastructure/compose.yml` | `alembic-migrations.log`, `compose-up.log` | 24 migrations to 0025 (head), 28 tables; 13 services started |
| `e2e/` | Acceptance test (API) and Playwright browser tests | Local | `tests/acceptance/run.sh`, `frontend/web/tests/e2e/` | `acceptance-run-per-check.log` (one line per check), `acceptance-run.log` (shell trace), `playwright-html-report/index.html`, `playwright-output.txt` | Acceptance 10 PASS, 1 SKIP; Playwright 13 passed, 3 skipped by design, 0 failed |
| `load-stress/` | k6 load (50 users) and stress (up to 300 users) | Local; the load run with the preprod CPU and memory (`tests/load/preprod-resources.yml`) | `tests/load/securehub.js` | `k6-*-report.html`, `k6-*-summary.json`, `k6-*-output.txt`, `docker-stats-*.txt`, `container-limits-load.txt` | Load (preprod resources): API p95 615 ms (target 500 ms not met), p99 819 ms, 0% errors. Stress (no limits): API p95 4.01 s, 0% errors |
| `dast/` | DAST of SecureHub: ZAP 2.17.1 baseline and signed-in API scan | Local | `tests/dast/run-dast.sh` | `*-report.html`, `*-report.json`, `*-console.txt`, `openapi-authscan.json` | 0 High, 2 Medium in both scans; 3 endpoints return HTTP 500 on bad input |
| `sast/semgrep-*`, `sast/trivy-stage4-*` | Semgrep (Stage 5) and Trivy SCA and IaC (Stage 4) | CI, master `f68dcd7` (run 49444291634) | `.github/workflows/01-ci.yml` | `semgrep-stage5-job-log.txt`, `trivy-stage4-job-log.txt` | Semgrep 66 findings, 0 blocking; Trivy exit 0 |
| `sast/trivy-misconfig-*` | IaC scan without `.trivyignore.yaml`, gate run, seeded misconfiguration | Local | `trivy config` with and without `.trivyignore.yaml` | `trivy-misconfig-all.json`, `-gate.txt`, `-seeded.txt` | 4 HIGH covered by the ignore file; gate exit 0; seeded Dockerfile exit 1 |
| `image-scan/` | Trivy scan of each container image before push | CI, workflow 04, `1b9b64c` (run 49286806452, the latest run that built images) | `.github/workflows/04-release.yml` | `build-<image>-job-log.txt` | 5 images, Total: 0 |
| `kubernetes/` | Read-only root filesystem for PostgreSQL and RabbitMQ on a local cluster | Local | `tests/kubernetes/read-only-rootfs.sh` | `read-only-rootfs-k8s-test.log` | Pass: writes to `/` refused, data survives pod restarts |
| `screenshots/` | Screenshots of the reports above and the evidence figures used in the report and slides | 18 Dec 2026 | — | `*.png` | — |

Open the HTML reports directly in a browser. For the k6 and ZAP runs the API rate limit was raised in the test stack only, so the tests measured the application rather than the limiter. The k6 numbers come from one laptop and are a baseline, not a capacity figure.
