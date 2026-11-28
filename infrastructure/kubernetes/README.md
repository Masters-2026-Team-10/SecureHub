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

```sh
./infrastructure/scripts/validate-preprod-charts.sh   # helm lint + render, kubeconform if installed
```

The charts were also rehearsed end to end on a local k3s cluster:
- all pods became ready and `scripts/smoke-test.sh` passed through Traefik;
- one queued SAST message scaled `semgrep-worker` from zero in about 10 s;
- from a scanner pod, PostgreSQL, the RabbitMQ admin port and `169.254.169.254` were unreachable;
- the deployer account could deploy only inside `securehub`.
