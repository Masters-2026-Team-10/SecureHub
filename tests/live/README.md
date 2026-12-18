# Live tests of a deployed environment

Checks run by hand against preprod after workflow 03 has created it and workflow 04 has deployed it. They are not part of CI.

| What | How | Script |
|---|---|---|
| Infrastructure security: DigitalOcean firewall rules, cluster settings, TLS certificate, HTTP headers, open ports on each node, Kubernetes Pod Security, network policies and container security contexts | `doctl` and `kubectl` (read-only), `openssl`, `curl`, `nc` | `tests/live/collect-preprod-evidence.sh <out-dir>` |
| Application, signed in through the real Cognito sign-in form (test account with MFA off): HTTPS redirect, security headers, API needs a session, internal routes refuse callers without the service credential, every main page loads without a server error, CSRF, SSRF guard, sign-out | Playwright, Chromium | `frontend/web/tests/live/preprod.spec.ts` |
| Passive DAST of the public web app | OWASP ZAP baseline | `zap-baseline.py -t https://<host>` |

```sh
tests/live/collect-preprod-evidence.sh docs/test-evidence/phase-1/preprod-live
cd frontend/web
set -a; . ~/.securehub-preprod-test.env; set +a   # SECUREHUB_E2E_EMAIL, SECUREHUB_E2E_PASSWORD
SECUREHUB_LIVE_URL=https://securehub-preprod.duckdns.org npx playwright test --config playwright.live.config.ts
```

Keep the test account's password out of the repository and the evidence; the spec reads it from the environment and never prints it.
