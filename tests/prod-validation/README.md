# Validation of a deployed environment

Checks run against preprod (and later production) after workflow 03 has created it and workflow 04 has deployed it. The scripts here run by hand; the two browser specs in `frontend/web/tests/prod-validation/` also run in workflow 04 after each deploy. None of them is part of CI.

| What | How | Script |
|---|---|---|
| Infrastructure security: DigitalOcean firewall rules, cluster settings, TLS certificate, HTTP headers, open ports on each node, Kubernetes Pod Security, network policies and container security contexts | `doctl` and `kubectl` (read-only), `openssl`, `curl`, `nc` | `tests/prod-validation/infra-audit.sh <out-dir>` |
| Application, signed in through the real Cognito sign-in form (test account with MFA off): HTTPS redirect, security headers, API needs a session, internal routes refuse callers without the service credential, every main page loads without a server error, CSRF, SSRF guard, sign-out | Playwright, Chromium | `frontend/web/tests/prod-validation/browser-smoke.spec.ts` |
| User journey, signed in: create a project, connect a repository, add/edit/run SAST and DAST scan configurations on the real scanners, triage and comment, AI explanation and chat, Telegram link, notifications, members; then an Editor and a Viewer account check the role matrix (Editors triage, run scans and ask the AI but cannot manage members; Viewers read and chat but cannot change anything), a role change and a removal take effect at once, no one reaches a project they are not a member of, a scan is cancelled, the AI history, notification and repository settings are used, and the findings report is exported. Also run by workflow 04 after each deploy | Playwright, Chromium; DAST target: `fixtures/vulnerable-web` behind a Cloudflare quick tunnel (`LIVE_DAST_TARGET`) | `frontend/web/tests/prod-validation/browser-journey.spec.ts` |
| Operations: scanner egress proxy refuses unauthorized and private destinations | `kubectl exec` into the proxy pod (no new pod) | `tests/prod-validation/egress-probe.py` |
| Operations: database backup and restore drill (pg_dump of the application schema, restored into a throwaway PostgreSQL 17, row counts and Alembic revision compared); run while nothing writes to the database | Docker, `DATABASE_URL` from the environment | `tests/prod-validation/backup-drill.sh` |
| Operations: self-healing (delete the platform API pod and time the outage from outside) and the scan workers back at 0 | `kubectl` against the environment | `tests/prod-validation/chaos.sh <host> <out-dir>` |
| Signed-in ZAP API scan of one project the test account owns, paced to stay under the rate limit (`ZAP_DELAY_MS`); the schema comes from the API pod (`OPENAPI_FILE`), because the environment does not publish it | OWASP ZAP 2.17.1 | `tests/prod-validation/zap-auth-scan.sh <host> <project-id> <out-dir>` |
| Load and stress against the environment as a signed-in user | k6 with `-e SESSION_COOKIE` and `-e PROJECT` | `tests/load/securehub.js` |
| Passive DAST of the public web app | OWASP ZAP baseline | `zap-baseline.py -t https://<host>` |

```sh
tests/prod-validation/infra-audit.sh docs/test-evidence/phase-1/preprod-live
cd frontend/web
set -a; . ~/.securehub-preprod-test.env; set +a   # SECUREHUB_E2E_EMAIL, SECUREHUB_E2E_PASSWORD, SECUREHUB_E2E_EDITOR_EMAIL, SECUREHUB_E2E_VIEWER_EMAIL
SECUREHUB_LIVE_URL=https://securehub-preprod.duckdns.org npx playwright test --config playwright.live.config.ts
```

Keep the test account's password out of the repository and the evidence; the spec reads it from the environment and never prints it.
