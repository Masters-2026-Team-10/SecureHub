# SecureHub on Kubernetes

Helm charts and per-environment values for SecureHub on DigitalOcean Kubernetes. The design is in [`12-digitalocean-doks-preprod.md`](../../docs/design-docs/architecture-diagrams/12-digitalocean-doks-preprod.md). Each environment's cluster is created by [`infrastructure/digitalocean/doks`](../digitalocean/doks/README.md).

```
charts/                 shared charts (below)
environments/<env>/     values-<chart>.yaml for one environment, e.g. environments/preprod/
```

An environment is identified by its folder name, which must match its folder under `infrastructure/digitalocean/doks/environments/`. Its GitHub secrets and variables use the name in capitals as a prefix (`PREPROD_` for preprod).

| Chart | Installed by | Namespace | Contents |
|---|---|---|---|
| `charts/cluster-bootstrap` | workflow 08, after apply | `securehub` | Namespace (pod security `baseline`), default-deny network policies, namespaced `securehub-deployer` account |
| `charts/keda` | workflow 08 | `keda` | KEDA 2.21.1 (pinned in `Chart.lock`) |
| `charts/traefik` | workflow 08 | `traefik` | Traefik 3.7 on the node's ports 80/443, Let's Encrypt HTTP-01, certificates on a retained 1 GiB volume, no load balancer |
| `charts/securehub-data` | workflow 10 | `securehub` | RabbitMQ 3.13 on a retained volume and its read-only `keda` user; PostgreSQL 16 unless the environment uses an external database |
| `charts/securehub` | workflow 10 | `securehub` | API, four workers, web, scanners (KEDA 0–2), migrations, collector, DuckDNS updater, ingress, network policies |

Each chart's own `values.yaml` holds only its structure: which processes exist, their commands, queue and Secret names, and pinned images. Everything specific to an environment lives in `environments/<env>/values-<chart>.yaml`: registry, configuration, sizes, scaling, storage class, Traefik ports and Let's Encrypt. Secrets are never in these files or in Helm values. Workflow 10 creates the Kubernetes Secrets from the environment's `<ENV>_*` GitHub secrets (`infrastructure/scripts/render_secrets.py <env>`), and the charts reference them by name.

## Delivery

1. **CI** (workflow 00) passes on `master`.
2. **Workflow 09** builds only the images whose inputs changed since the automatically deployed environment's `deployed/<env>` tag (`infrastructure/ci/service-map.json`). Images are built once per commit, not per environment; the web image has that environment's Cognito IDs baked in. It scans each with Trivy. When `<ENV>_ENABLED` is `true`, it pushes them to GHCR tagged with the commit SHA, and attests them when the repository is public (GitHub offers attestations for private repositories only on Enterprise Cloud).
3. **Workflow 10** deploys to the automatically deployed environment (`AUTO_DEPLOY_ENVIRONMENT`, currently preprod), or to the environment chosen on a manual run. It applies the Secrets, then `securehub-data`, then `securehub`:
   - two hooks run first: the DuckDNS update, so the name points at Traefik's node before the ingress asks Let's Encrypt for a certificate, then the migration;
   - services whose image did not change keep their running tag;
   - it uses `--rollback-on-failure`, then verifies the deployment, then moves `deployed/<env>`.
   
   A failed verification rolls back to the previous release.

To add an environment, copy `environments/preprod` here and under `infrastructure/digitalocean/doks/environments/`, change the values (including `SECUREHUB_ENV` and `OTEL_DEPLOYMENT_ENVIRONMENT`, which must equal the folder name), add the `<ENV>_` secrets and variables, and add the name to the `environment` choices in workflows 08 and 10.

For preprod, the GitHub secret names have a `PREPROD_` prefix (for example, `PREPROD_SCANNER_EGRESS_SECRET`). The workflows map them to neutral Secret keys such as `SCANNER_EGRESS_SECRET`, matching the local `.env` key names. Generate separate values for each environment; never copy the local `.env` secrets into GitHub. The complete secret/variable list and setup steps are in [`preprod-one-time-setup.md`](../../docs/design-docs/preprod-one-time-setup.md).

## Behaviour worth knowing

- **Scanners** have no fixed replica count; KEDA owns it. A deploy never stops a running scan, and pods get 330 s to finish when scaled down. A DaemonSet keeps both scanner images on every node, so scaling up from zero takes about 10 seconds.
- **Network policies:**
  - default deny;
  - trusted backend pods can reach in-namespace services; scanners can reach only DNS, the API, RabbitMQ, telemetry and the egress proxy;
  - scanner containers have no direct internet or database route; the proxy checks the active attempt's allowed host and blocks private DNS answers and off-host redirects;
  - public egress is limited to HTTPS and is available to the API, collector, DNS updater and the proxy, never to private ranges or the metadata endpoint;
  - with an external database, only labelled database clients may reach public addresses on TCP 5432.
- **web:** the image's nginx config resolves the collector through Docker's DNS (`127.0.0.11`). An init container copies it with the cluster DNS server and the collector's full name. It fails if either line changes, so the copy cannot drift silently.
- **Collector:** runs the repository's `observability/` configuration plus a small Kubernetes override. Pod security forbids the host mounts the `hostmetrics` receiver needs, so host metrics are not collected.
- **Storage:** volumes use `do-block-storage-retain`, so data survives restarts, deploys and node replacement. Destroying the environment deletes them (`project_empty_before_delete` in the OpenTofu stack).
- **External PostgreSQL:** an environment sets `postgres.enabled: false` in its `values-securehub-data.yaml` and stores the connection URL in the `<ENV>_DATABASE_URL` secret; `check-config.sh` then requires it. Preprod uses a Supabase project in Singapore through its session pooler (port 5432, `sslmode=require`); the transaction pooler (6543) does not work with the backend's prepared statements, and the direct connection is IPv6-only. The data lives outside the cluster, so a cluster rebuild keeps it.

## Checks

Before merge, with no cluster needed:

```sh
./infrastructure/scripts/validate-charts.sh   # every chart, every environment: helm lint + render, kubeconform if installed
```

These checks validate the chart structure and rendered resources; they do not exercise a live cluster. A live scanner-egress check requires a running Kubernetes cluster and the deployment secrets. On preprod, set `PREPROD_ENABLED=true`, publish the images through workflow 09, then let workflow 10 deploy them. Workflow 10 applies the Kubernetes Secrets from GitHub Actions, verifies the deployment and network isolation, and rolls back if verification fails. No manual `kubectl create secret` step is needed.

**After every `apply`**, workflow 08 runs `infrastructure/scripts/verify-cluster.sh <env>` with the short-lived admin credential. It checks:
- the nodes are Ready;
- every pod in kube-system, keda and traefik is Ready;
- KEDA's metrics API is available;
- the `securehub` namespace enforces the pod-security level in the environment's values (`baseline` in preprod) and has the default-deny policy and the deployer token;
- the node answers on ports 80 and 443 from the internet, which proves the firewall and Traefik's hostPort.

**After every deploy**, workflow 10 runs `infrastructure/scripts/verify-deploy.sh <env> <host> <image>` with the deployer credential. It checks:
- every always-on workload and both data stores are rolled out;
- both KEDA scalers are Ready;
- the public name serves a valid Let's Encrypt certificate (it waits up to 5 minutes for DNS and issuance on a first deploy);
- `scripts/smoke-test.sh` passes against the public URL;
- a short-lived scanner-labeled pod can reach the API, AMQP, telemetry and the proxy, but direct public internet, PostgreSQL, RabbitMQ management and `169.254.169.254` are blocked;
- a separate proxy-labeled pod can reach public HTTPS through the egress policy but cannot reach private addresses or metadata.

A failed deploy check rolls back to the previous release, and `deployed/<env>` stays where it was. Results appear in the run summary.

The automated network checks prove that policies and the proxy path are reachable; they do not perform a real Git clone. For a functional post-deploy check, run a SAST scan against a public repository you are authorized to scan and confirm that the scan completes. For a before/after comparison, record the baseline on the old deployment, then run the same configuration after workflow 10 completes. Without an existing cluster there is no live "before" state; a new DOKS cluster can only provide the post-deploy check.

Both scripts were run on a local k3s cluster, the deploy check as the deployer account. Every check passed except those that need the public DigitalOcean node: its external IP, DNS, the Let's Encrypt certificate and the HTTPS smoke test.
