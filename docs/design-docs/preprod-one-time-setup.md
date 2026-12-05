# Preprod one-time setup

Manual, one-time steps that must be done before the preprod infrastructure workflow can provision DigitalOcean Kubernetes. See [12-digitalocean-doks-preprod.md](architecture-diagrams/12-digitalocean-doks-preprod.md) for the design. This page lists names and where values come from. It never contains the values themselves.

## Checklist

| Step | What you end up with |
|---|---|
| 0. Mac tools | `doctl`, `helm`, `tofu`, `gh`, `kubectl`, `openssl` installed |
| 1. DuckDNS | Sub-domain `securehub-preprod` and its token |
| 2. DigitalOcean | Account with 2FA, billing alert, scoped API token |
| 3. State passphrase | Key that encrypts the OpenTofu state |
| 4. App secrets | Five random application secrets |
| 5. GitHub | Registry pull token, private packages allowed, `tfstate` branch |
| 6. Grafana Cloud | `preprod` telemetry token |
| 7. Optional | Cognito app client, Telegram bot |
| 8. GitHub secrets and variables | Every `PREPROD_*` value added |
| 9. After the cluster exists | Deployer kubeconfig secret |

Rules:
- Every value goes into the **Passwords** app first, in an entry named `SecureHub preprod – …`.
- Never paste a value into chat, an issue, a commit or a screenshot.
- In GitHub, use **Repository** secrets and variables only. Don't touch the existing unprefixed secrets, `DOMAIN`/`PUBLIC_URL`, or the `staging - …` environments.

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
3. If it offers to create a Droplet or project, **skip it**. The cluster goes into the account's default project.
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
   | kubernetes | create, read, update, delete, **access_cluster** (downloads the cluster login used to install add-ons and create the deploy credential) |
   | vpc | create, read, update, delete |
   | firewall | create, read, update, delete |
   | project | create, read, update, delete |
   | tag | create, read |
   | regions, sizes, actions | read |
   | block_storage | read, delete |
   | droplet, load_balancer | read |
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
   To confirm `access_cluster` is ticked (once a cluster exists): `doctl kubernetes cluster kubeconfig show securehub-preprod >/dev/null && echo OK`. A `403 Forbidden` means the scope is missing; create a new token with it.

**2d. Region default VPC:** open **Networking → VPC**. If Singapore (SGP1) has no VPC yet, click **Create VPC Network**, choose SGP1 and a range that does not overlap `10.40.0.0/20` (for example `10.104.16.0/20`), then set it as the default from its **⋯** menu. DigitalOcean makes the first VPC in a region its default and never deletes a default VPC, so without this the preprod VPC becomes the default and a later destroy fails on it.

To host preprod on someone else's account, follow [Hosting on another DigitalOcean account](../../infrastructure/digitalocean/doks/README.md#hosting-on-another-digitalocean-account) instead of 2a.

## 3. State passphrase (1 min)
```sh
openssl rand -base64 32 | pbcopy
```
This generates the passphrase and copies it to your clipboard without showing it.

Paste it into Passwords → `SecureHub preprod – Tofu state passphrase` → Password. Also keep a second offline copy (e.g. printed). **If it's lost, the infrastructure state can't be read.**

## 4. App secrets (3 min)
Do this five times. Each run generates a value and copies it straight to your clipboard:
```sh
openssl rand -base64 32 | pbcopy
```
After each run, paste into Passwords → `SecureHub preprod – App secrets` → Notes, on its own line:
```
PREPROD_SESSION_SECRET=<paste>
PREPROD_INTERNAL_TOKEN=<paste>
PREPROD_POSTGRES_PASSWORD=<paste>
PREPROD_RABBITMQ_PASSWORD=<paste>
PREPROD_KEDA_RABBITMQ_PASSWORD=<paste>
```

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

## 8. Add to GitHub (≈10 min)
Repo → **Settings** → **Secrets and variables** → **Actions**.

**Secrets tab → Repository secrets → New repository secret** (Name, paste Secret, **Add secret**):

| Name | From |
|---|---|
| `PREPROD_DIGITALOCEAN_TOKEN` | §2c |
| `PREPROD_DUCKDNS_TOKEN` | DuckDNS entry |
| `PREPROD_TOFU_STATE_PASSPHRASE` | §3 |
| `PREPROD_GHCR_PULL_TOKEN` | §5a |
| `PREPROD_SESSION_SECRET` | §4 |
| `PREPROD_INTERNAL_TOKEN` | §4 |
| `PREPROD_POSTGRES_PASSWORD` | §4 |
| `PREPROD_RABBITMQ_PASSWORD` | §4 |
| `PREPROD_KEDA_RABBITMQ_PASSWORD` | §4 |
| `PREPROD_GRAFANA_CLOUD_OTLP_TOKEN` | §6 |
| `PREPROD_TELEGRAM_BOT_TOKEN`, `PREPROD_AI_API_KEY` | optional |

**Variables tab → Repository variables → New repository variable:**

| Name | Value |
|---|---|
| `PREPROD_ENABLED` | `true` allows infra apply and deploys; `false` (or unset) is plan-only |
| `PREPROD_DUCKDNS_SUBDOMAIN` | `securehub-preprod` |
| `PREPROD_ACME_EMAIL` | your email (Let's Encrypt expiry notices only) |
| `PREPROD_DO_REGION` | no longer used: the region is in `infrastructure/digitalocean/doks/environments/preprod/values.tfvars`. You can delete this variable. |
| `PREPROD_GHCR_PULL_USERNAME` | the GitHub username that owns the §5a token |
| `PREPROD_COGNITO_USER_POOL_ID`, `PREPROD_COGNITO_USER_POOL_CLIENT_ID` | optional, from §7 |

Check from Terminal (names only, never values):
```sh
gh secret list | grep PREPROD_
gh variable list | grep PREPROD_
```

With `PREPROD_ENABLED=false`, checks and plans still run, but nothing is applied to DigitalOcean and nothing is deployed to the cluster. A manual apply or deploy fails with an "Apply blocked" message. It does **not** delete the cluster or stop its billing. Either way, each workflow first checks that its secrets and variables are set and lists any missing names before touching DigitalOcean or the cluster.

## 9. First rollout (after the preprod PRs are merged)
1. **DigitalOcean token:** if your token does not have `kubernetes:access_cluster` (§2c), create a new token with it and paste it over `PREPROD_DIGITALOCEAN_TOKEN`. Run `doctl auth init --context securehub-preprod` again with the new token.
2. **Optional:** add the repository variable `PREPROD_PLATFORM_ADMIN_EMAILS` with the email(s) that should be platform admins, separated by commas.
3. Set `PREPROD_ENABLED` to `true`.
4. **Create the cluster:**
   - Run **Actions → SecureHub 8 - Infrastructure → Run workflow** on `master` with `environment: preprod` and `operation: plan`, and check the summary says `3 to add` (VPC, cluster, firewall).
   - Run it again with `operation: apply`. About 10 minutes: the cluster, then the add-ons KEDA and Traefik.
5. **Store the deploy credential.** From the repository folder on your Mac:
   ```sh
   doctl auth switch --context securehub-preprod
   ./infrastructure/scripts/create-deployer-kubeconfig.sh preprod
   ```
   It prints `PREPROD_KUBECONFIG_DEPLOYER updated (namespace securehub only).` The credential itself is never shown.
6. **First deploy:** run **Actions → SecureHub 9 - Publish images → Run workflow** on `master` with `force_all` ticked. When it finishes, **SecureHub 10 - Deploy** starts by itself and deploys to preprod.
7. Open `https://securehub-preprod.duckdns.org`. The first visit can take a few minutes while DNS updates and the certificate is issued.

## 10. Destroying preprod (only BHAARATH002)

Only `BHAARATH002` can run a destroy, and only while `PREPROD_ENABLED` is `true`. It takes two runs of **Actions → SecureHub 8 - Infrastructure → Run workflow** on `master`, both with `environment: preprod`:

1. **Preview.**
   - Set `operation: destroy-preview` and `confirm_destroy: destroy securehub-preprod`.
   - Open the run summary and check the list: the cluster, firewall and VPC (`3 to destroy`).
   - Note the run ID the summary shows.
2. **Destroy.** Within 24 hours, run again with:
   - `operation: destroy`,
   - `confirm_destroy: destroy securehub-preprod`,
   - `preview_run_id: <the run ID from step 1>`.
   
   It removes exactly what the preview showed. If `master` or the state changed in between, it refuses; run a new preview.

**What destroy removes:** everything OpenTofu created (the cluster and its nodes, the firewall and the VPC). After this, the node's ~$48/month charge stops. A `securehub-preprod` project created by an earlier version of the stack is left in place; delete it under **Projects** once it is empty.

**What it does not remove:** the block-storage volumes for RabbitMQ and the TLS certificates. Kubernetes creates them when the app is deployed, not OpenTofu, and destroy leaves them so their data is never lost by accident. They cost about $0.20/month together. The destroy run lists them under **Kept volumes**. A later apply and deploy does **not** reuse them; it creates new, empty volumes.
- **To delete them:** in the DigitalOcean console open **Volumes**, find the `pvc-…` volumes listed in the run summary, choose **More → Destroy** on each, and confirm. Or run `doctl compute volume delete <id>`. This cannot be undone. Check that the bill reaches $0 under **Billing** the next day.

The DuckDNS name `securehub-preprod.duckdns.org` stays registered (free) and points at an unused IP until the cluster is rebuilt.

## Reminders
- **Day 83:** regenerate the DigitalOcean token, GHCR pull token and Grafana token, then paste the new values over the same GitHub secrets.
- The DuckDNS token doesn't expire.
