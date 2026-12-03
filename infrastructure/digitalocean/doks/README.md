# DigitalOcean Kubernetes clusters (OpenTofu)

Provisions one DigitalOcean Kubernetes cluster per SecureHub environment. The preprod design is in [`12-digitalocean-doks-preprod.md`](../../../docs/design-docs/architecture-diagrams/12-digitalocean-doks-preprod.md), and the one-time account setup is in [`preprod-one-time-setup.md`](../../../docs/design-docs/preprod-one-time-setup.md).

These files are separate from the Droplet deployment in `infrastructure/digitalocean/`. They have their own state and share no resources with it.

```
stack/                          all OpenTofu code, shared by every environment:
                                versions (state encryption, backend), providers,
                                variables, main (VPC, cluster, firewall, project), outputs
environments/<env>/values.tfvars  the only file per environment: region, network
                                range, Kubernetes version, node size and count,
                                project environment, maintenance window
```

An environment is identified by its folder name. The workflow runs the stack with `-var-file=../environments/<env>/values.tfvars` and passes the name itself, so every resource is called `securehub-<env>`. Its GitHub secrets and variables use the name in capitals as a prefix, for example `PREPROD_` for `preprod`.

| Resource (stack) | Purpose |
|---|---|
| `digitalocean_vpc.this` | Private network for the nodes (`10.40.0.0/20` in preprod) |
| `digitalocean_kubernetes_cluster.this` | Free control plane, latest patch of the chosen minor version, one autoscaling node pool, auto and surge upgrades in the maintenance window |
| `digitalocean_firewall.public_web` | Opens TCP 80 and 443 on the cluster's nodes, for Traefik's hostPort |
| `digitalocean_project.this` | Groups the cluster for billing |

The cluster keeps its block-storage volumes when it is destroyed (`destroy_all_associated_resources = false`), so their data is not lost by accident. A rebuilt cluster does not reattach them: its first deploy creates new, empty volumes, and the old ones stay detached until you delete them.

The node pool starts at `min_nodes` and the autoscaler owns the node count after that; OpenTofu ignores later changes to it.

**preprod** (`environments/preprod/values.tfvars`): `securehub-preprod` in `sgp1`, one `s-4vcpu-8gb` node autoscaling 1–2, Kubernetes 1.37.x, upgrades on Sunday 18:00 UTC.

## Changing an environment

Edit its `values.tfvars` in a pull request. The pull request shows the plan for that environment only. When it merges to `master`, workflow 08 applies it, if `<ENV>_ENABLED` is `true`; otherwise it only plans. A change to `stack/` plans, and on merge applies, every environment.

`validate-tofu.sh` rejects an environment folder that holds anything besides `values.tfvars`, a values file that sets a variable the stack does not declare, or one that sets `environment`, `do_token` or `state_passphrase`.

## Adding an environment

1. Copy `environments/preprod` to `environments/<env>` and edit `values.tfvars` (use a network range that does not overlap another environment).
2. Add the `<ENV>_` secrets and variables listed in workflow 08.
3. Add `<env>` to the workflow's `environment` choice.

## Running it

Only the **SecureHub 8 - Infrastructure** workflow applies changes. On a manual run, choose the environment and the operation.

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

Only the owner (`BHAARATH002`, checked by GitHub user ID as well as name) can destroy a cluster, and only from a manual run on `master` while `<ENV>_ENABLED` is `true`. It takes two runs of the workflow, for the same environment:

1. **Preview:** `operation: destroy-preview`, `confirm_destroy: destroy securehub-<env>`. The run summary lists what will be destroyed and gives the run ID. The encrypted plan is kept for one day.
2. **Destroy:** after checking the preview, `operation: destroy`, the same confirmation, and `preview_run_id: <that run ID>`. The run applies exactly the reviewed plan, then commits the emptied encrypted state to `tfstate`, even if it fails part-way.

The destroy run refuses to go ahead when:
- the preview is older than 24 hours, failed, was started by someone else, or ran on a different `master` commit;
- the preview was for another environment;
- the state changed after the preview;
- someone other than the owner starts the run or re-runs it.

Block-storage volumes (RabbitMQ, certificates, and PostgreSQL when it runs in the cluster) are kept and listed in the summary. They cost USD 0.10 per GiB-month until you delete them in the DigitalOcean console. A later apply and deploy does **not** reuse them: it creates new, empty volumes, so the old ones only hold the data until you delete them. The OpenTofu token can read volumes but not delete them, so deleting them is a console step.

The owner check is in the workflow file. Repository admins can still change that file through a reviewed pull request, or delete a cluster in the DigitalOcean console with access to that account.

## State

Each environment's state is encrypted with its `<ENV>_TOFU_STATE_PASSPHRASE` (PBKDF2 + AES-GCM, `enforced = true`). The workflow commits it as `<env>.tfstate` to the orphan `tfstate` branch after every apply, including a failed one, and refuses to commit a file that is not encrypted. Losing the passphrase makes that state unreadable.

Runs that write an environment's state are serialised by its `tofu-state-<env>` concurrency group. Don't apply from a laptop: a local apply would not update the `tfstate` branch.
