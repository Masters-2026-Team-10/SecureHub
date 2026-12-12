# Single-Droplet Deployment Checklist

This file lists the GitHub secrets/variables the single-droplet workflow
(`.github/workflows/05-deploy-single-droplet.yml`) reads, and the Droplet-side
prerequisites. It deploys without DigitalOcean Container Registry, Spaces, or
Terraform: the repo is uploaded over SSH and images are built directly on the
Droplet.

## 1. Droplet prerequisites

- Droplet is Ubuntu (24.04 or 22.04).
- The DigitalOcean **Reserved IP is assigned to the Droplet** (creating it is
  not enough). The reserved IP should be reachable over SSH.
- An SSH key is registered on the Droplet (authorized for `root`), and you have
  its private key locally.
- Ports 80 and 443 are reachable (default for new Droplets).
- A public hostname that resolves to the reserved IP. The zero-cost option is
  nip.io, e.g. `129.212.216.25.nip.io`. If Let's Encrypt issuance fails on
  nip.io (occasional rate limits), fall back to `129.212.216.25.sslip.io` or a
  real domain. Caddy needs a resolvable FQDN to provision a trusted certificate.

## 2. GitHub repository secrets (Actions → Secrets and variables → Actions)

Generate values with `openssl rand -hex 32` (or `-hex 48`). For database/URL
passwords use hex so they are URL-safe (letters, digits only — no `@`, `:`,
`/`, or `#`).

| Secret name                | Required | Notes                                                    |
| -------------------------- | -------- | -------------------------------------------------------- |
| `DROPLET_SSH_PRIVATE_KEY`  | Yes      | Private key matching the Droplet's registered key         |
| `DROPLET_SSH_HOST`         | Yes      | Reserved IP, e.g. `129.212.216.25`                        |
| `DROPLET_SSH_USER`         | No       | Defaults to `root`                                       |
| `SESSION_SECRET`           | Yes      | 64-char hex string                                        |
| `INTERNAL_TOKEN`           | Yes      | 64-char hex string                                        |
| `SCANNER_SAST_CLAIM_TOKEN` | Yes      | 64-char hex string; used only to claim SAST jobs             |
| `SCANNER_DAST_CLAIM_TOKEN` | Yes      | 64-char hex string; used only to claim DAST jobs             |
| `SCANNER_EGRESS_SECRET`    | Yes      | 64-char hex string; keep it on the backend only            |
| `RABBITMQ_SAST_PASSWORD`   | Yes      | 64-char hex password for the SAST queue-only account        |
| `RABBITMQ_DAST_PASSWORD`   | Yes      | 64-char hex password for the DAST queue-only account        |
| `POSTGRES_PASSWORD`        | Yes      | Hex string (URL-safe), used in `DATABASE_URL`             |
| `RABBITMQ_PASSWORD`        | Yes      | Hex string (URL-safe), used in `RABBITMQ_URL`             |
| `LOCAL_DEMO_PASSWORD`      | Yes      | Password used to seed the three demo accounts             |
| `COGNITO_USER_POOL_ID`     | No       | GitHub secret name is still `VITE_COGNITO_USER_POOL_ID`; only needed for Cognito |
| `COGNITO_USER_POOL_CLIENT_ID` | No    | GitHub secret name is still `VITE_COGNITO_USER_POOL_CLIENT_ID`; only needed for Cognito |

The following are optional and must be left **empty or single-line** (the
workflow inlines them into `.env.cloud`; multiline values like a PEM key would
break the file format). A basic database-auth deployment needs none of them:

`AI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_APP_ID`,
`GITHUB_PRIVATE_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`.

> `GITHUB_PRIVATE_KEY` is only for GitHub App integrations and is multiline;
> leave it blank for a basic deploy.

Telemetry secrets are optional; without them the stack still deploys:

| Secret name                | Required | Notes                                                    |
| -------------------------- | -------- | -------------------------------------------------------- |
| `GRAFANA_CLOUD_OTLP_TOKEN` | No       | Write-only Grafana Cloud token; without it the collector only logs telemetry locally and the deploy prints a warning |
| `GRAFANA_SA_TOKEN`         | No       | Grafana service-account token (Editor + Alerting Provisioning Writer, or Admin) used by workflow 07 to apply dashboards and alerts |

See `docs/design-docs/observability-grafana-cloud.md` for how to create them.

## 3. GitHub repository variables

| Variable name         | Required | Value                                                     |
| --------------------- | -------- | --------------------------------------------------------- |
| `DOMAIN`              | Yes      | `129.212.216.25.nip.io`                                   |
| `PUBLIC_URL`          | Yes      | `https://129.212.216.25.nip.io`                           |
| `AI_BASE_URL`         | Yes      | OpenAI-compatible API base URL of the hosted AI provider, e.g. `https://api.example.com/v1` |
| `AI_MODEL`            | Yes      | Model offered by that provider                             |

## 4. Notes

- Production uses a hosted, OpenAI-compatible AI provider. Set
  `AI_BASE_URL` and `AI_MODEL` as variables and `AI_API_KEY` as a secret. If
  the endpoint is unreachable or the model is not offered, AI requests return
  "AI unavailable"; scans and triage still work.

- Login uses a `Secure` session cookie when `SECUREHUB_ENV=production`, which
  is why the origin must be HTTPS. A bare `http://<ip>` deploy will not persist
  login. Using `<ip>.nip.io` gives Caddy a domain to obtain a trusted cert with
  no DNS purchase.
- The reserved IP keeps `DROPLET_SSH_HOST`, `DOMAIN`, and `PUBLIC_URL` stable
  across Droplet recreate. Without it they change every time.
- After a deploy, the "Check the OpenTelemetry Collector" step should print
  `Collector: running cloud …`. In Grafana, open the **SecureHub** folder and
  confirm data for `deployment_environment=production`.
- First deploy builds eleven images on the Droplet, so runtime is several
  minutes (workflow timeout is 60 minutes).
