# DigitalOcean Kubernetes clusters (OpenTofu)

Provisions one DigitalOcean Kubernetes cluster per SecureHub environment. The preprod design is in [`12-digitalocean-doks-preprod.md`](../../../docs/design-docs/architecture-diagrams/12-digitalocean-doks-preprod.md), and the one-time account setup is in [`preprod-one-time-setup.md`](../../../docs/design-docs/preprod-one-time-setup.md).

These files are separate from the Droplet deployment in `infrastructure/digitalocean/`. They have their own state and share no resources with it.

```
modules/cluster/        shared module: VPC, cluster, public-web firewall, project
environments/<env>/     one root per environment: state encryption, provider,
                        and the module call with that environment's values
```

An environment is identified by its folder name. Workflow 08 lists the folders, plans every one on a pull request, and lets you pick one for a manual run. Its GitHub secrets and variables use the name in capitals as a prefix, for example `PREPROD_` for `preprod`.

| Resource (module) | Purpose |
|---|---|
| `digitalocean_vpc.this` | Private network for the nodes (`10.40.0.0/20` in preprod) |
| `digitalocean_kubernetes_cluster.this` | Free control plane, latest patch of the chosen minor version, one autoscaling node pool, auto and surge upgrades in the maintenance window |
| `digitalocean_firewall.public_web` | Opens TCP 80 and 443 on the cluster's nodes, for Traefik's hostPort |
| `digitalocean_project.this` | Groups the cluster for billing |

The cluster keeps its block-storage volumes when it is destroyed (`destroy_all_associated_resources = false`), so the Postgres data can be re-bound to a rebuilt cluster.

**preprod:** `securehub-preprod`, one `s-4vcpu-8gb` node autoscaling 1–2, Kubernetes 1.37.x, upgrades on Sunday 18:00 UTC.

## Adding an environment

1. Copy `environments/preprod` to `environments/<env>` and change the values in its `main.tf` (name, sizes, network range, project environment).
2. Add the `<ENV>_` secrets and variables listed in workflow 08.
3. Add `<env>` to the workflow's `environment` choice.

## Running it

Only the **SecureHub 8 - Infrastructure** workflow applies changes. On a manual run, choose the environment and the operation.

- A pull request touching this folder validates and plans every environment. The plans are in the run summary.
- **Run workflow** on `master` with `operation: apply` applies the chosen environment.

The repository variable `<ENV>_ENABLED` controls whether that environment can change. With `true`, apply and destroy are allowed. With any other value, or unset, the environment is plan-only: validation, preflight and plan still run, but a manual apply or destroy fails in the **Blocked** job and nothing changes. Plan-only does not destroy the cluster or stop its billing.

Before plan or apply, and whatever the switch says, a preflight job:

1. runs `infrastructure/scripts/check-config.sh <env> infra`, which lists every missing secret or variable by its GitHub name;
2. checks DigitalOcean accepts the token, which catches an expired token;
3. checks the `tfstate` branch exists.

Static checks need no credentials and cover the module and every environment:

```sh
./infrastructure/scripts/validate-tofu.sh
```

## Destroying an environment

Only the owner (`BHAARATH002`, checked by GitHub user ID as well as name) can destroy a cluster, and only from a manual run on `master` while `<ENV>_ENABLED` is `true`. It takes two runs of the workflow, for the same environment:

1. **Preview:** `operation: destroy-preview`, `confirm_destroy: destroy securehub-<env>`. The run summary lists what will be destroyed and gives the run ID. The encrypted plan is kept for one day.
2. **Destroy:** after checking the preview, `operation: destroy`, the same confirmation, and `preview_run_id: <that run ID>`. The run applies exactly the reviewed plan, then commits the emptied encrypted state to `tfstate`, even if it fails part-way.

The destroy run refuses to go ahead when:
- the preview is older than 24 hours, failed, was started by someone else, or ran on a different `master` commit;
- the preview was for another environment;
- the state changed after the preview;
- someone other than the owner starts the run or re-runs it.

Block-storage volumes (Postgres, RabbitMQ, certificates) are kept and listed in the summary. They cost USD 0.10 per GiB-month until you delete them in the DigitalOcean console. A later apply and deploy re-uses them.

The owner check is in the workflow file. Repository admins can still change that file through a reviewed pull request, or delete a cluster in the DigitalOcean console with access to that account.

## State

Each environment's state is encrypted with its `<ENV>_TOFU_STATE_PASSPHRASE` (PBKDF2 + AES-GCM, `enforced = true`). The workflow commits it as `<env>.tfstate` to the orphan `tfstate` branch after every apply, including a failed one, and refuses to commit a file that is not encrypted. Losing the passphrase makes that state unreadable.

Runs that write an environment's state are serialised by its `tofu-state-<env>` concurrency group. Don't apply from a laptop: a local apply would not update the `tfstate` branch.
