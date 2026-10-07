# SecureHub CI/CD

This document describes the GitHub Actions pipeline that validates SecureHub and
delivers it to a single DigitalOcean Droplet, and lists the repository secrets
and variables the workflows require.

## Workflows

| Workflow | File | Trigger | Purpose |
| --- | --- | --- | --- |
| SecureHub Build, Test and Acceptance | `.github/workflows/00-securehub-ci.yml` | `push` / `pull_request` to `master` and `feature/cicd-digitalocean` | Orchestrates the CI jobs below. |
| 0 - Lint | `.github/workflows/05-lint.yml` | called by CI | shellcheck on the POSIX launchers and actionlint on the workflow YAML. |
| 1 - Backend validation | `.github/workflows/01-backend-validation.yml` | called by CI | ruff, pip-audit, unit tests, engineering-standards check, gitleaks, launcher syntax. |
| 1b - Security scan | `.github/workflows/06-security-scan.yml` | called by CI | Trivy filesystem (dependency) and config (Dockerfile/Compose/Terraform) scans. |
| 2 - Frontend build | `.github/workflows/02-frontend-build.yml` | called by CI | npm audit, Prettier, ESLint, tsc, vitest, Vite build. |
| 3 - Local acceptance | `.github/workflows/03-local-acceptance.yml` | called by CI | Terraform validate, Compose acceptance environment, `tests/acceptance/run.sh`. |
| 4 - Deploy to DigitalOcean | `.github/workflows/04-deploy-digitalocean.yml` | `push` to `master` / `feature/cicd-digitalocean`, or manual dispatch | Build and push images, Trivy image scan, Terraform apply, SSH deploy, smoke test, rollback on failure. |

CI job order: **Lint → (Backend validation ∥ Security scan) → Frontend build → Local acceptance**.

CD job order: **Build and push → Scan images (Trivy) → Provision (Terraform) → Deploy and smoke test**.

## Required repository secrets

Add these under **Settings → Secrets and variables → Actions → Secrets**.

| Secret | Description |
| --- | --- |
| `DIGITALOCEAN_ACCESS_TOKEN` | DigitalOcean API token with read/write access to Droplets, DNS, VPC, Firewalls, and the Container Registry. Used by `doctl` and the Terraform provider. |
| `SPACES_ACCESS_KEY_ID` | Spaces access key for the Terraform remote-state bucket. |
| `SPACES_SECRET_ACCESS_KEY` | Spaces secret key for the Terraform remote-state bucket. |
| `SSH_PRIVATE_KEY` | Private key matching the SSH key registered in DigitalOcean. |
| `ENV_CLOUD` | Full contents of the production `.env.cloud` file (see `.env.cloud.example`). |
| `SSH_HOST` *(optional)* | Droplet hostname or IP. Falls back to the Terraform `app_ip` output when unset. |
| `SSH_USER` *(optional)* | SSH user. Defaults to `root`. |

`GITHUB_TOKEN` is provided automatically and is used by the gitleaks step; it does
not need to be added.

## Required repository variables

Add these under **Settings → Secrets and variables → Actions → Variables**.

| Variable | Description |
| --- | --- |
| `TF_VAR_domain` | Base domain managed in DigitalOcean DNS (for example `example.com`). |
| `TF_VAR_ssh_fingerprint` | Fingerprint of the SSH key registered in DigitalOcean. |
| `TF_VAR_region` | DigitalOcean region slug (for example `sgp1`). Also used to build the Spaces endpoint. |
| `TF_VAR_droplet_size` | Droplet size slug (for example `s-4vcpu-8gb`). |
| `TF_STATE_BUCKET` | Spaces bucket holding the Terraform state. |
| `PUBLIC_URL` | Hosted HTTPS origin used by the smoke test (for example `https://securehub.example.com`). |

## How the Droplet runs the release

The CD workflow builds each application image, pushes it to the DigitalOcean
Container Registry as `registry.digitalocean.com/securehub/<service>:<git-sha>`,
and then deploys by pulling those immutable tags. The Droplet never receives the
source tree, so `infrastructure/digitalocean/compose.production.yml` references
registry images rather than `build:` contexts.

The deploy step supplies three environment variables to `docker compose` on the
Droplet:

| Variable | Value | Purpose |
| --- | --- | --- |
| `IMAGE_VERSION` | `${{ github.sha }}` | Selects the immutable image tag to pull. |
| `SECUREHUB_REGISTRY` | `registry.digitalocean.com` | Registry host for the image references. |
| `SECUREHUB_MIGRATIONS_DIR` | `/opt/securehub/migrations` | Host path to the SQL migrations uploaded by the deploy step. |

Before pulling, the deploy step runs `docker login registry.digitalocean.com`
on the Droplet using `DIGITALOCEAN_ACCESS_TOKEN`, so the private registry images
can be fetched. The compose file defaults `SECUREHUB_REGISTRY` to
`registry.digitalocean.com`, `IMAGE_VERSION` to `latest`, and
`SECUREHUB_MIGRATIONS_DIR` to `../../backend/database/migrations`, which keeps
`docker compose config` working for local validation without those variables set.

## Notes

- `ENV_CLOUD` is a single secret containing the whole production environment
  file. Rotating one value requires re-pasting the entire file. Ensure the
  `PUBLIC_URL` inside it matches the `PUBLIC_URL` variable.

- `TF_VAR_region` is consumed both as a Terraform variable and to construct the
  Spaces endpoint (`https://<region>.digitaloceanspaces.com`), so it must be a
  valid Spaces region.
- The CI workflows require none of the secrets above; they run with the
  automatic `GITHUB_TOKEN` only.
- Trivy image scanning gates the deploy: a HIGH or CRITICAL finding in any built
  image stops the pipeline before infrastructure or SSH steps run. Accepted
  risks can be recorded in a `.trivyignore` file.
