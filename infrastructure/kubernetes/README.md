# SecureHub on Kubernetes (preprod)

Helm charts and preprod values for SecureHub on DigitalOcean Kubernetes. The design is in [`12-digitalocean-doks-preprod.md`](../../docs/design-docs/architecture-diagrams/12-digitalocean-doks-preprod.md). The cluster itself is created by [`infrastructure/digitalocean/doks`](../digitalocean/doks/README.md).

| Chart | Installed by | Namespace | Contents |
|---|---|---|---|
| `charts/cluster-bootstrap` | workflow 08, after apply | `securehub` | Namespace (pod security `baseline`), default-deny network policies, namespaced `securehub-deployer` account |
| `charts/keda` | workflow 08 | `keda` | KEDA 2.21.1 (pinned in `Chart.lock`) |
| `charts/traefik` | workflow 08 | `traefik` | Traefik 3.7 on the node's ports 80/443, Let's Encrypt HTTP-01, certificates on a retained 1 GiB volume, no load balancer |
| `charts/securehub-data` | workflow 10 | `securehub` | PostgreSQL 16 and RabbitMQ 3.13 on retained volumes, and the read-only `keda` RabbitMQ user |
| `charts/securehub` | workflow 10 | `securehub` | API, four workers, web, scanners (KEDA 0–2), migrations, collector, DuckDNS updater, ingress, network policies |

Each chart's own `values.yaml` holds only its structure: which processes exist, their commands, queue and Secret names, and pinned images. Everything specific to preprod lives in `environments/preprod/values-<chart>.yaml`: registry, configuration, sizes, scaling, storage class, Traefik ports and Let's Encrypt. Secrets are never in these files or in Helm values. Workflow 10 creates the Kubernetes Secrets from the `PREPROD_*` GitHub secrets (`infrastructure/scripts/preprod_secrets.py`), and the charts reference them by name.

## Delivery

1. **CI** (workflow 00) passes on `master`.
2. **Workflow 09** builds only the images whose inputs changed since the `deployed/preprod` tag (`infrastructure/ci/service-map.json`). It scans each with Trivy. When `PREPROD_ENABLED` is `true`, it pushes them to GHCR tagged with the commit SHA and attests them.
3. **Workflow 10** applies the Secrets, then `securehub-data`, then `securehub`:
   - the migration hook runs first;
   - services whose image did not change keep their running tag;
   - it uses `--rollback-on-failure`, then runs `scripts/smoke-test.sh`, then moves `deployed/preprod`.
   
   A failed smoke test rolls back to the previous release.

## Behaviour worth knowing

- **Scanners** have no fixed replica count; KEDA owns it. A deploy never stops a running scan, and pods get 330 s to finish when scaled down. A DaemonSet keeps both scanner images on every node, so scaling up from zero takes about 10 seconds.
- **Network policies:**
  - default deny;
  - every pod may resolve DNS and reach pods in the namespace, but only labelled clients are accepted by PostgreSQL (`securehub.io/postgres-client`) and RabbitMQ (`securehub.io/rabbitmq-client`);
  - internet egress is for the API, the collector, the DuckDNS updater and the scanners only, and never to private ranges or the metadata endpoint.
- **web:** the image's nginx config resolves the collector through Docker's DNS (`127.0.0.11`). An init container copies it with the cluster DNS server and the collector's full name. It fails if either line changes, so the copy cannot drift silently.
- **Collector:** runs the repository's `observability/` configuration plus a small Kubernetes override. Pod security forbids the host mounts the `hostmetrics` receiver needs, so host metrics are not collected.
- **Storage:** volumes use `do-block-storage-retain`, so data survives restarts, deploys, node replacement and a cluster destroy.

## Checks

Before merge, with no cluster needed:

```sh
./infrastructure/scripts/validate-preprod-charts.sh   # helm lint + render, kubeconform if installed
```

**After every `apply`**, workflow 08 runs `infrastructure/scripts/verify-preprod-cluster.sh` with the short-lived admin credential. It checks:
- the nodes are Ready;
- every pod in kube-system, keda and traefik is Ready;
- KEDA's metrics API is available;
- the `securehub` namespace enforces `baseline` and has the default-deny policy and the deployer token;
- the node answers on ports 80 and 443 from the internet, which proves the firewall and Traefik's hostPort.

**After every deploy**, workflow 10 runs `infrastructure/scripts/verify-preprod-deploy.sh` with the deployer credential. It checks:
- every always-on workload and both data stores are rolled out;
- both KEDA scalers are Ready;
- the public name serves a valid Let's Encrypt certificate (it waits up to 5 minutes for DNS and issuance on a first deploy);
- `scripts/smoke-test.sh` passes against the public URL;
- a short-lived pod with the scanner network labels can reach the API, AMQP and the internet, but not PostgreSQL, the RabbitMQ management API or `169.254.169.254`.

A failed deploy check rolls back to the previous release, and `deployed/preprod` stays where it was. Results appear in the run summary.

Both scripts were run on a local k3s cluster, the deploy check as the deployer account. Every check passed except those that need the public DigitalOcean node: its external IP, DNS, the Let's Encrypt certificate and the HTTPS smoke test.
