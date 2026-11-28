# Preprod one-time setup

Manual, one-time steps that must be done before the preprod infrastructure workflow can provision DigitalOcean Kubernetes. See [12-digitalocean-doks-preprod.md](architecture-diagrams/12-digitalocean-doks-preprod.md) for the design. This page lists names and where values come from. It never contains the values themselves.

## Checklist

| Step | What you end up with |
|---|---|
| 0. Mac tools | `doctl`, `helm`, `tofu`, `gh`, `kubectl`, `openssl` installed |
| 1. DuckDNS | Sub-domain `securehub-preprod` and its token |
| 2. DigitalOcean | Account with 2FA, billing alert, scoped API token |
| 3. State passphrase | Key that encrypts the OpenTofu state |
| 4. Preprod env file | One `.env` text holding every preprod setting and secret |
| 5. GitHub | Registry pull token, private packages allowed, `tfstate` branch |
| 6. Grafana Cloud | `preprod` telemetry token |
| 7. Optional | Cognito app client, Telegram bot |
| 8. GitHub secrets | Three repository secrets added |
| 9. After the cluster exists | Deployer kubeconfig secret |

Rules:
- Configuration lives in **one place: three GitHub repository secrets** (a fourth is added after the cluster exists). There are no GitHub variables and no committed settings files.
- Keep the master copy of each value in the **Passwords** app, in an entry named `SecureHub preprod – …`.
- Never paste a value into chat, an issue, a commit or a screenshot.
- Don't touch the existing unprefixed secrets, the `DOMAIN`/`PUBLIC_URL` variables, or the `staging - …` environments; they belong to the Droplet and Render.

## 0. Mac tools (≈10 min)
```sh
brew install doctl helm opentofu kubectl
gh auth status   # if not logged in: gh auth login
```

## 1. DuckDNS (≈5 min)
1. Open https://www.duckdns.org and sign in with GitHub.
2. Copy the **token** shown at the top into Passwords → `SecureHub preprod – DuckDNS token` → Password.
3. Under **domains**, add the sub-domain `securehub-preprod`. If it's taken, choose another name and use it everywhere below.
4. Verify the token in Terminal. This also points the name at a placeholder, so your own IP isn't published:
   ```sh
   read -s -p "DuckDNS token: " T; echo
   curl -s "https://www.duckdns.org/update?domains=securehub-preprod&token=$T&ip=127.0.0.1&verbose=true"; echo
   unset T
   ```
   Expect `OK`, `127.0.0.1` and `UPDATED`. The cluster later replaces the IP automatically.

## 2. DigitalOcean (≈15 min)
**2a. Account**
1. Open https://cloud.digitalocean.com/registrations/new and sign up.
2. Verify your email and add a payment card.
3. If it offers to create a Droplet or project, **skip it**. OpenTofu creates the project.
4. Turn on 2FA: avatar (top right) → **My Account** → **Security** → **Two-factor authentication** → set up with an authenticator app. Save the backup codes in Passwords.

**2b. Billing alert:** **Billing** (left menu) → **Billing Alerts** → On → **$60** → Save.

**2c. API token**
1. Open **API** (left menu) → **Tokens** tab → **Generate New Token**.
2. Fill in:
   - Name `securehub-preprod-tofu`
   - Expiration **90 days**
   - **Custom Scopes**, ticked as below:

   | Resource | Tick |
   |---|---|
   | kubernetes | create, read, update, delete |
   | vpc | create, read, update, delete |
   | firewall | create, read, update, delete |
   | project | create, read, update |
   | tag | create, read |
   | regions, sizes, actions | read |
   | droplet, block_storage, load_balancer | read |
   | image, snapshot | read (DigitalOcean asks for these as required scopes) |

   If the page says a scope requires another one, tick it.
3. Click **Generate Token**.
4. Copy the `dop_v1_…` value (shown once) into Passwords → `SecureHub preprod – DigitalOcean token` → Password. Scopes can't be edited later; to change them, delete the token and create a new one.
5. Check it in Terminal:
   ```sh
   doctl auth init --context securehub-preprod   # paste the token
   doctl auth switch --context securehub-preprod
   doctl kubernetes options versions             # lists versions = OK
   doctl vpcs list                               # succeeds = OK
   ```

## 3. State passphrase (1 min)
```sh
openssl rand -base64 32 | pbcopy
```
This generates the passphrase and copies it to your clipboard without showing it.

Paste it into Passwords → `SecureHub preprod – Tofu state passphrase` → Password. Also keep a second offline copy (e.g. printed). **If it's lost, the infrastructure state can't be read.**

## 4. Preprod env file (≈10 min)
Everything the preprod app needs lives in one `.env`-style text, kept as a Passwords note and pasted into a single GitHub secret in §8. It starts from `.env.example`; preprod only needs the keys below.

1. In Passwords, create a note entry `SecureHub preprod – PREPROD_ENV`.
2. Paste this template into its **Notes** field:
   ```
   SECUREHUB_ENV=preprod
   PUBLIC_URL=https://securehub-preprod.duckdns.org
   AUTH_PROVIDER=database
   PLATFORM_ADMIN_EMAILS=<your email>
   SESSION_HOURS=12
   SESSION_SECRET=<generate>
   INTERNAL_TOKEN=<generate>
   POSTGRES_PASSWORD=<generate>
   RABBITMQ_PASSWORD=<generate>
   KEDA_RABBITMQ_PASSWORD=<generate>
   SCAN_PROVIDER=local
   SCAN_PROVIDERS_ALLOWED=local
   AI_BASE_URL=
   AI_API_KEY=
   TELEGRAM_BOT_TOKEN=
   TELEGRAM_MODE=polling
   TELEGRAM_WEBHOOK_SECRET=<generate>
   GRAFANA_CLOUD_OTLP_ENDPOINT=https://otlp-gateway-prod-ap-southeast-1.grafana.net/otlp
   GRAFANA_CLOUD_INSTANCE_ID=1935954
   GRAFANA_CLOUD_OTLP_TOKEN=<from §6>
   OTEL_DEPLOYMENT_ENVIRONMENT=preprod
   DUCKDNS_SUBDOMAIN=securehub-preprod
   DUCKDNS_TOKEN=<from §1>
   ACME_EMAIL=<your email>
   GHCR_PULL_USERNAME=<your GitHub username>
   GHCR_PULL_TOKEN=<from §5a>
   ```
3. Replace each `<generate>` with a fresh random value. Run this once per value; it copies the value straight to your clipboard without showing it, then paste:
   ```sh
   openssl rand -base64 32 | tr -d '/+=' | pbcopy
   ```
4. Fill the other `<…>` placeholders as you finish §5a and §6. Leave `AI_*` and `TELEGRAM_BOT_TOKEN` empty unless you use them; for Cognito sign-in, set `AUTH_PROVIDER=cognito` and add `COGNITO_USER_POOL_ID` and `COGNITO_USER_POOL_CLIENT_ID` from §7.

The deploy workflow adds `DATABASE_URL` and `RABBITMQ_URL` itself (they point at in-cluster services), stops with a list of any missing required keys, and ignores keys preprod does not use (`LOCAL_DEMO_PASSWORD`, `MINIO_ROOT_PASSWORD`, `REDIS_URL`).

## 5. GitHub (≈15 min)
**5a. Container-registry pull token** (lets the cluster download your private images)
1. On github.com: avatar → **Settings** → **Developer settings** (bottom of the left menu) → **Personal access tokens** → **Tokens (classic)** → **Generate new token** → **Generate new token (classic)**.
2. Fill in:
   - Note `securehub-preprod-ghcr-pull`
   - Expiration **90 days**
   - Scopes: tick **only `read:packages`**
3. Click **Generate token** and copy the `ghp_…` value into Passwords → `SecureHub preprod – GHCR pull token` (Username = your GitHub username).
4. Check it. Paste the token at the prompt (nothing is shown) rather than piping the clipboard, which may hold other text:
   ```sh
   read -s -p "GHCR token: " T; echo
   echo "$T" | docker login ghcr.io -u YOUR_GITHUB_USERNAME --password-stdin
   unset T
   ```
   You should see `Login Succeeded`. Use your GitHub username, not your email.

**5b. Allow private packages in the org** (needs org owner)
1. Open https://github.com/organizations/Masters-2026-Team-10/settings/packages.
2. Under **Package creation**, tick **Private**, then **Save**.

**5c. Protect `master`** (skip on the GitHub Free plan)

GitHub doesn't enforce rulesets or branch protection on private repositories in Free organizations; the settings page shows a warning and the API returns 403. There is nothing useful to create until the organization upgrades. After an upgrade, create a branch ruleset for `master` that requires a pull request, blocks force pushes, and requires the CI job checks by their reported names (for example `1 - Backend validation / Compile, unit test and validate launchers`), not the workflow name.

**5d. Encrypted-state branch** (once per repository; skip if `git ls-remote --heads origin tfstate` already shows it)
```sh
tree=$(git hash-object -t tree /dev/null)
git push origin "$(git commit-tree "$tree" -m 'chore: init encrypted OpenTofu state branch')":refs/heads/tfstate
```

## 6. Grafana Cloud (≈5 min)
1. Open https://grafana.com → sign in → **My Account**.
2. Left menu → **Security** → **Access Policies**.
3. Find **`securehub-otlp-writer`**. Its scopes should be exactly `metrics:write`, `logs:write`, `traces:write`.
4. On that policy → **Add token** → name `preprod`, expiry about 90 days → **Create**.
5. Copy it into Passwords → `SecureHub preprod – Grafana OTLP token`.
6. Check it with the curl under **"Token check from a shell"** in `docs/design-docs/observability-grafana-cloud.md`, using the new token. Expect `200`.

## 7. Optional
**Cognito**, only if preprod should use Cognito sign-in:
1. AWS Console → **Cognito** → **User pools** → your pool (ap-southeast-2) → **App clients** → **Create app client**.
2. Choose a public client with no client secret. Copy the other settings from the existing client.
3. Set the callback and sign-out URLs to `https://securehub-preprod.duckdns.org/...`, matching the existing client's paths.
4. Save the Client ID.

**Telegram:**
1. In Telegram, message **@BotFather** → `/newbot` → name it e.g. *SecureHub Preprod*.
2. Copy the token into Passwords.

## 8. Add to GitHub (≈5 min)
Repo → **Settings** → **Secrets and variables** → **Actions** → **Secrets** tab → **New repository secret**:

| Name | Value |
|---|---|
| `PREPROD_ENV` | The whole text of the `SecureHub preprod – PREPROD_ENV` note (§4) |
| `PREPROD_DIGITALOCEAN_TOKEN` | §2c |
| `PREPROD_TOFU_STATE_PASSPHRASE` | §3 |

Check from Terminal (names only, never values):
```sh
gh secret list | grep PREPROD_
```
You should see exactly those three. If you added separate `PREPROD_*` secrets or variables earlier, delete them: `gh secret delete NAME` / `gh variable delete NAME`.

**Changing a value later:** edit the Passwords note, paste the whole text into `PREPROD_ENV` again (GitHub secrets are write-only, so it is always a full replace), then re-run the deploy workflow.

## 9. Later (guided when the cluster exists)
1. Run **Actions → 08-preprod-infra → Run workflow** on `master`.
2. Then create `PREPROD_KUBECONFIG_DEPLOYER` with the deployer-kubeconfig script added alongside the Helm charts.

## Reminders
- **Day 83:** regenerate the DigitalOcean token, GHCR pull token and Grafana token, then paste the new values over the same GitHub secrets.
- The DuckDNS token doesn't expire.
