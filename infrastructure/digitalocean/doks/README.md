# Preprod cluster (OpenTofu)

Provisions the SecureHub preprod environment on DigitalOcean Kubernetes. The design is in [`12-digitalocean-doks-preprod.md`](../../../docs/design-docs/architecture-diagrams/12-digitalocean-doks-preprod.md), and the one-time account setup is in [`preprod-one-time-setup.md`](../../../docs/design-docs/preprod-one-time-setup.md).

This module is separate from the Droplet deployment in `infrastructure/digitalocean/`. It has its own state and shares no resources with it.

| Resource | Purpose |
|---|---|
| `digitalocean_vpc.preprod` | Private network `10.40.0.0/20` for the nodes |
| `digitalocean_kubernetes_cluster.preprod` | Free control plane, latest `1.37.x`, one `s-4vcpu-8gb` pool autoscaling 1–2, auto and surge upgrades on Sunday 18:00 UTC |
| `digitalocean_firewall.public_web` | Opens TCP 80 and 443 on nodes tagged `securehub-preprod`, for Traefik's hostPort |
| `digitalocean_project.preprod` | Groups the cluster for billing |

The cluster keeps its block-storage volumes when it is destroyed (`destroy_all_associated_resources = false`), so the Postgres data can be re-bound to a rebuilt cluster.

## Running it

The repository variable `PREPROD_ENABLED` controls whether changes can be made. With `true`, apply is allowed. With any other value, or unset, preprod is plan-only: validation, preflight and plan still run, but a manual apply fails in the **Apply blocked** job and nothing is changed. Plan-only mode does not destroy the cluster or stop its billing.

Before plan or apply, and whatever the switch says, a preflight job:

1. runs `infrastructure/scripts/check-preprod-config.sh infra`, which lists every missing secret or variable by name,
2. checks DigitalOcean accepts the token, which catches an expired token,
3. checks the `tfstate` branch exists.

Only the **SecureHub 8 - Preprod infrastructure** workflow applies changes:

- A pull request touching this folder runs validate and plan. The plan is in the run summary.
- **Actions → SecureHub 8 - Preprod infrastructure → Run workflow** on `master` with `operation: apply` applies it.

Static checks need no credentials:

```sh
./infrastructure/scripts/validate-preprod.sh
```

## Destroying it

Only the preprod owner (`BHAARATH002`, checked by GitHub user ID as well as name) can destroy the cluster, and only from a manual run on `master` while `PREPROD_ENABLED` is `true`. It takes two runs of the workflow:

1. **Preview:** `operation: destroy-preview`, `confirm_destroy: destroy securehub-preprod`. The run summary lists what will be destroyed and gives the run ID. The encrypted plan is kept for one day.
2. **Destroy:** after checking the preview, `operation: destroy`, `confirm_destroy: destroy securehub-preprod`, `preview_run_id: <that run ID>`. The run applies exactly the reviewed plan, then commits the emptied encrypted state to `tfstate`, even if it fails part-way.

The destroy run refuses to go ahead when:
- the preview is older than 24 hours, failed, was started by someone else, or ran on a different `master` commit;
- the state changed after the preview;
- someone other than the owner starts the run or re-runs it.

Block-storage volumes (Postgres, RabbitMQ, certificates) are kept and listed in the summary. They cost USD 0.10 per GiB-month until you delete them in the DigitalOcean console. A later apply and deploy re-uses them.

The owner check is in this workflow file. Repository admins can still change the file through a reviewed pull request, or delete the cluster in the DigitalOcean console with access to that account.

## State

OpenTofu encrypts the state with `PREPROD_TOFU_STATE_PASSPHRASE` (PBKDF2 + AES-GCM, `enforced = true`). The workflow commits the encrypted `preprod.tfstate` to the orphan `tfstate` branch after every apply, including a failed one, and refuses to commit a file that is not encrypted. Losing the passphrase makes the state unreadable.

Runs are serialised by the `preprod-tofu-state` concurrency group. Don't apply from a laptop: a local apply would not update the `tfstate` branch.
