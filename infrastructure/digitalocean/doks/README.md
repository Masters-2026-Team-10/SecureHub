# DigitalOcean Kubernetes clusters (OpenTofu)

Provisions one DigitalOcean Kubernetes cluster per SecureHub environment. The preprod design is in [`12-digitalocean-doks-preprod.md`](../../../docs/design-docs/architecture-diagrams/12-digitalocean-doks-preprod.md), and the one-time account setup is in [`preprod-one-time-setup.md`](../../../docs/design-docs/preprod-one-time-setup.md).

These files are separate from the Droplet deployment in `infrastructure/digitalocean/`. They have their own state and share no resources with it.

```
stack/                          all OpenTofu code, shared by every environment:
                                versions (state encryption, backend), providers,
                                variables, main (VPC, cluster, firewall), outputs
environments/<env>/values.tfvars  the only file per environment: region, network
                                range, Kubernetes version, node size and count,
                                maintenance window
```

An environment is identified by its folder name. The workflow runs the stack with `-var-file=../environments/<env>/values.tfvars` and passes the name itself, so every resource is called `securehub-<env>`. Its GitHub secrets and variables use the name in capitals as a prefix, for example `PREPROD_` for `preprod`.

| Resource (stack) | Purpose |
|---|---|
| `digitalocean_vpc.this` | Private network for the nodes (`10.40.0.0/20` in preprod) |
| `digitalocean_kubernetes_cluster.this` | Free control plane, latest patch of the chosen minor version, one autoscaling node pool, auto and surge upgrades in the maintenance window |
| `digitalocean_firewall.public_web` | Opens TCP 80 and 443 on the cluster's nodes, for Traefik's hostPort |
| `terraform_data.vpc_empty_before_delete` | Nothing on create. On destroy it runs between the cluster and VPC deletes and waits (up to 15 minutes) until the deleted cluster's nodes have left the VPC, which DigitalOcean requires before deleting it |
| `digitalocean_project.this` | Groups the environment's cluster, its volumes and its billing (`securehub-<env>`). Deleted last on destroy |
| `digitalocean_project_resources.cluster` | Puts the cluster in the project. Only this attachment is managed, so the volumes DigitalOcean adds to the project do not show as drift |
| `terraform_data.project_empty_before_delete` | Nothing on create. On destroy it waits (up to 15 minutes) until the project is empty, which DigitalOcean requires before deleting it |

A destroy also deletes the block-storage volumes Kubernetes created for the cluster: after the cluster delete, `terraform_data.project_empty_before_delete` deletes the volumes the DigitalOcean CSI driver created in the environment's project, then the project. (`destroy_all_associated_resources = true` asks DigitalOcean to do this with the cluster, but it left the volumes in a test on 2026-12-06.) A rebuilt cluster never reattaches old volumes, so keeping them would only cost money. Data that must outlive the cluster belongs outside it, like preprod's database on Supabase.

The node pool starts at `min_nodes` and the autoscaler owns the node count after that; OpenTofu ignores later changes to it.

**preprod** (`environments/preprod/values.tfvars`): `securehub-preprod` in `sgp1`, one `s-4vcpu-8gb` node autoscaling 1–2, Kubernetes 1.37.x, upgrades on Sunday 18:00 UTC.

## Why a Kubernetes cluster and not App Platform

DigitalOcean App Platform needs no cluster to look after, but it cannot run SecureHub as designed:

- **Scanners scale to zero.** KEDA starts 0–2 scanner pods from the RabbitMQ queue length and stops them when the queue is empty. App Platform keeps at least one instance of every component running and scales on CPU, so both scanners (ZAP needs about 1–1.5 GiB) would run around the clock.
- **RabbitMQ needs a disk.** Queued scan jobs survive restarts on a block-storage volume. App Platform containers have no persistent volumes, and DigitalOcean has no managed RabbitMQ.
- **Network isolation.** Every pod starts from a default-deny policy. Scanners, which send traffic to arbitrary targets, cannot reach PostgreSQL, the RabbitMQ management API or the cloud metadata endpoint, and `verify-deploy.sh` checks this on every deploy. App Platform has no per-component network policy.
- **Portability.** The same Helm charts and OpenTofu stack run on any Kubernetes provider.

**The frontend stays in the cluster too.** App Platform could host the built React app as a free static site, but:

- **One origin.** nginx serves the app and proxies `/api/` to the platform API and browser telemetry to the collector. The session cookie is `HttpOnly`, `Secure` and `SameSite=Lax`, which works only when the app and the API share an origin. A separate `*.ondigitalocean.app` origin would need CORS on the API, a `SameSite=None` cookie, which loses its cross-site request forgery protection, and a public collector endpoint.
- **The backend stays private.** Only the ingress is public; the API, RabbitMQ and the collector have no public address.
- **One release.** The web and platform images come from the same commit and deploy together, and the smoke test checks the UI, the API proxy and the telemetry route in one run. No new UI ever calls an old API.
- **One set of security headers.** HSTS, the content security policy and the other headers are set once, at Traefik, for the app and the API.
- **Same image everywhere.** The nginx image that runs locally, on staging and on the Droplet is the one that runs here.

**Cost** (DigitalOcean list prices, July 2026):

| | Cost per month |
|---|---|
| This cluster | about USD 48 for one `s-4vcpu-8gb` node. The control plane is free. A second node costs about USD 0.07 an hour while scans run. Volumes cost USD 0.10 per GiB (about USD 0.20 for the two 1 GiB volumes). There is no load balancer. |
| Frontend on App Platform instead | USD 0 (up to 3 static sites free). It would save nothing either, because the node is needed for the backend whatever happens to the frontend. |
| Whole system on App Platform | At least USD 5 per component per month (1 shared vCPU, 512 MiB) for about ten always-on components, with larger sizes for the scanners, and still no RabbitMQ. |

## Changing an environment

Edit its `values.tfvars` in a pull request. The pull request shows the plan for that environment only. When it merges to `master` and CI (workflow 01) passes on that commit, workflow 03 applies it, if `<ENV>_ENABLED` is `true`; otherwise it only plans. A change to `stack/` plans, and on merge applies, every environment.

`validate-tofu.sh` rejects an environment folder that holds anything besides `values.tfvars`, a values file that sets a variable the stack does not declare, or one that sets `environment`, `do_token` or `state_passphrase`.

## Adding an environment

1. Copy `environments/preprod` to `environments/<env>` and edit `values.tfvars` (use a network range that does not overlap another environment).
2. Add the `<ENV>_` secrets and variables listed in workflow 03.
3. Add `<env>` to the workflow's `environment` choice.

## Hosting on another DigitalOcean account

The cluster is billed to whichever account issues `<ENV>_DIGITALOCEAN_TOKEN`. To host an environment on someone else's account, for example a sponsor's, only the token changes. The code, the charts, the other secrets and the external services stay the same.

**The account owner:**

1. Invites the maintainer to the account's team: **Settings → Team → Invite member**, role **Member**. Billing stays with the owner, and the owner can remove the access at any time.
2. Checks the team has a payment method. A new account may also need DigitalOcean to raise its Kubernetes limits.
3. Sets a billing alert: **Billing → Billing Alerts**, for example USD 60.
4. Opens **Networking → VPC**. If the region (`sgp1` for preprod) has no VPC yet, creates one there as the region default, with any range that does not overlap the environment's `vpc_ip_range`. DigitalOcean makes the first VPC in a region its default and never deletes a default VPC. Without this step, the environment's own VPC would become the default, and a later destroy would fail on it.

**The maintainer, signed in to the owner's team:**

1. Creates the API token: **API → Tokens → Generate New Token**, expiry 90 days, custom scopes:

   | Resource | Scopes |
   |---|---|
   | kubernetes | create, read, update, delete, access_cluster |
   | vpc, firewall | create, read, update, delete |
   | project | create, read, update, delete |
   | tag | create, read |
   | block_storage | read, delete |
   | regions, sizes, actions, droplet, load_balancer, image, snapshot | read |

   `block_storage` delete lets a destroy delete the cluster's volumes.
2. Replaces the `<ENV>_DIGITALOCEAN_TOKEN` repository secret with the new token.
3. Points the local `doctl` at the new account: `doctl auth init --context securehub-<env>`.
4. Sets the `<ENV>_ENABLED` variable to `true`, then runs **SecureHub 3 - Infrastructure** on `master` with `operation: apply`. The first apply on a new account starts from empty state. If the environment already ran on another account, destroy it there first. Its state describes resources on that account.

## Running it

Only the **SecureHub 3 - Infrastructure** workflow applies changes. On a manual run, choose the environment and the operation.

- A pull request validates the stack and plans the affected environments. The plans are in the run summary.
- A merge to `master` applies the affected environments that are switched on.
- **Run workflow** on `master` with `operation: apply` applies the chosen environment at any time.

The repository variable `<ENV>_ENABLED` controls whether that environment can change. With `true`, apply and destroy are allowed. With any other value, or unset, the environment is plan-only: validation, preflight and plan still run, but a manual apply or destroy fails in the **Blocked** job and nothing changes. Plan-only does not destroy the cluster or stop its billing.

Before plan or apply, and whatever the switch says, a preflight job:

1. runs `infrastructure/scripts/check-config.sh <env> infra`, which lists every missing secret or variable by its GitHub name;
2. checks DigitalOcean accepts the token, which catches an expired token;
3. checks the `tfstate` branch exists.

Static checks need no credentials and cover the stack and every environment's values:

```sh
./infrastructure/scripts/validate-tofu.sh
```

## Destroying an environment

Only the approved destroyers (`BHAARATH002` and `GrimPerspective`, listed in `DESTROY_ALLOWED` in workflow 03 and checked by GitHub user ID as well as name) can destroy a cluster, and only from a manual run on `master` while `<ENV>_ENABLED` is `true`. It takes two runs of the workflow, for the same environment:

1. **Preview:** `operation: destroy-preview`, `confirm_destroy: destroy securehub-<env>`. The run summary lists what will be destroyed and gives the run ID. The encrypted plan is kept for one day.
2. **Destroy:** after checking the preview, `operation: destroy`, the same confirmation, and `preview_run_id: <that run ID>`. The run applies exactly the reviewed plan, then commits the emptied encrypted state to `tfstate`, even if it fails part-way.

The destroy run refuses to go ahead when:
- the preview is older than 24 hours, failed, was started by someone else, or ran on a different `master` commit;
- the preview was for another environment;
- the state changed after the preview;
- someone other than the owner starts the run or re-runs it.

The destroy also deletes the block-storage volumes Kubernetes created in the environment's project (RabbitMQ, certificates, and PostgreSQL when it runs in the cluster), and their data. They are not in the OpenTofu plan, so the preview lists them separately. After the destroy, the run summary lists any `pvc-` volume still in the region, with a warning.

The owner check is in the workflow file. Repository admins can still change that file through a reviewed pull request, or delete a cluster in the DigitalOcean console with access to that account.

## State

Each environment's state is encrypted with its `<ENV>_TOFU_STATE_PASSPHRASE` (PBKDF2 + AES-GCM, `enforced = true`). The workflow commits it as `<env>.tfstate` to the orphan `tfstate` branch after every apply, including a failed one, and refuses to commit a file that is not encrypted. Losing the passphrase makes that state unreadable.

Runs that write an environment's state are serialised by its `tofu-state-<env>` concurrency group. Don't apply from a laptop: a local apply would not update the `tfstate` branch.
