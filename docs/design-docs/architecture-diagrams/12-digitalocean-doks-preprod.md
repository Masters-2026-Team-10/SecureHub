# DigitalOcean Kubernetes preprod

This document describes the `preprod` environment: SecureHub running on DigitalOcean Kubernetes (DOKS) as one workload per process, provisioned with OpenTofu and delivered by GitHub Actions. It sits alongside the existing environments and does not change them (see [Existing environments](#existing-environments)).

Prices are USD list prices from digitalocean.com/pricing, read on 2026-11-28.

## Deployment view

```plantuml
@startuml SecureHub_DOKS_Preprod

title SecureHub preprod on DigitalOcean Kubernetes

actor User
cloud "DuckDNS (free)" as Edge
cloud "GitHub" as GH {
  artifact "GHCR images\n:<commit-sha>" as GHCR
  node "Actions\n08 infra / 09 publish / 10 deploy" as Actions
}
cloud "Grafana Cloud" as Grafana

node "DigitalOcean sgp1 — VPC 10.40.0.0/20" {
  node "DOKS control plane (managed, free)" as CP
  node "Node pool default — 1 x s-4vcpu-8gb (autoscale 1-2)" {
    package "namespace securehub (PSA baseline, default-deny NetworkPolicy)" {
      component "traefik\n(hostPort 80/443, Let's Encrypt)" as Traefik
      component "duckdns-updater\n(CronJob, 5 min)" as Updater
      component "web (nginx)" as Web
      component "platform-api" as API
      component "outbox-relay" as Relay
      component "recovery" as Recovery
      component "scans-events" as Events
      component "findings-consumer" as Findings
      queue "rabbitmq\n(StatefulSet, 1 GiB)" as MQ
      database "postgres 16\n(StatefulSet, 5 GiB, Retain)" as DB
      component "semgrep-worker\nKEDA 0-2" as Semgrep
      component "zap-worker\nKEDA 0-2" as Zap
      component "otel-collector" as Collector
    }
    package "namespace keda" {
      component "KEDA operator" as KEDA
    }
  }
}

User ..> Edge : resolve securehub-preprod.duckdns.org
User --> Traefik : HTTPS (node public IP)
Updater ..> Edge : update A record
Traefik --> Web : /
Web --> API : /api/ (platform:8000)
API --> DB
Relay --> DB
Relay --> MQ : publish + confirm
Recovery --> DB
Events --> MQ
Events --> DB
Findings --> MQ
Findings --> DB
MQ --> Semgrep : securehub.scanner.sast
MQ --> Zap : securehub.scanner.dast
Semgrep --> API : claim / heartbeat / result
Zap --> API : claim / heartbeat / result
KEDA ..> MQ : queue depth (management API)
API ..> Collector : OTLP
Collector ..> Grafana : logs, metrics, traces
Actions ..> GHCR : push
Actions ..> CP : OpenTofu / Helm

@enduml
```

There is no load balancer and no purchased domain:

- **Address:** the free name `securehub-preprod.duckdns.org` points at the node's public IP. A CronJob refreshes the record every 5 minutes, so it follows the node when DigitalOcean replaces it.
- **Ingress:** Traefik listens on the node's ports 80 and 443 and obtains a Let's Encrypt certificate (HTTP-01). A DigitalOcean cloud firewall opens only those two ports.
- **Routing:** the `web` pod keeps proxying `/api/` to `platform:8000`, so the browser stays same-origin.
- **Telemetry:** goes through the repository's existing OpenTelemetry Collector configuration (`observability/`) to Grafana Cloud.

## Workloads

| Logical component ([05](05-logical-architecture.md)) | Kubernetes workload | Replicas |
| --- | --- | --- |
| React SPA | Deployment `web` | 1 |
| Platform API and domain modules (Identity, Scan, Findings, Notifications, AI) | Deployment `platform-api` | 1 |
| Scan Event Consumer | Deployment `scans-events` | 1 |
| Findings ingest consumer | Deployment `findings-consumer` | 1 |
| Recovery Role | Deployment `recovery` | 1 |
| Transactional Outbox Relay | Deployment `outbox-relay` | 1 |
| RabbitMQ | StatefulSet `rabbitmq` | 1 |
| Shared PostgreSQL | StatefulSet `postgres` | 1 |
| SAST workers | Deployment `semgrep-worker` | 0–2 (KEDA) |
| DAST workers | Deployment `zap-worker` | 0–2 (KEDA) |
| Schema migration | Job (Helm pre-install/pre-upgrade hook) running `alembic upgrade head` | per release |

The `platform-api`, the four workers and the migration Job use the same `platform` image with different commands, so they are released together. The scanner workers are released independently; they depend only on the versioned queue contracts `scanner.sast.v1` and `scanner.dast.v1`.

### Scanner scale-to-zero

KEDA scales each scanner Deployment between 0 and 2 replicas from the depth of its queue:

- The trigger reads the RabbitMQ management API, which counts ready and unacknowledged messages, so a pod that is mid-scan is not scaled away.
- The backend declares both scanner queues (`declare_topology` in `backend/shared/securehub/messaging.py`), so messages published while no scanner pod exists are kept.
- `terminationGracePeriodSeconds` exceeds the scanner timeouts. If a pod still stops mid-scan, lease expiry and the Recovery role reschedule the job, as described in [07](07-worker-claim.md).
- The first scan after an idle period waits for a pod to start, typically 10–30 seconds.

### Node memory budget

| Workload | Request / limit |
| --- | --- |
| platform-api | 384Mi / 512Mi |
| outbox-relay, recovery, scans-events, findings-consumer | 192Mi / 384Mi each |
| web | 64Mi / 128Mi |
| postgres | 512Mi / 768Mi |
| rabbitmq | 384Mi / 512Mi |
| semgrep-worker, zap-worker | 1Gi / 1.5Gi each |
| traefik | 64Mi / 128Mi |
| otel-collector | 128Mi / 256Mi |
| KEDA | ~150Mi |

Requests total about 2.6 GiB with the scanners idle and about 4.6 GiB with both scanners running, within the roughly 6.5 GiB allocatable on an `s-4vcpu-8gb` node.

## Resources and monthly cost

| Resource | Provider | Specification | USD/month |
| --- | --- | --- | --- |
| DOKS control plane | DigitalOcean | Managed, non-HA | 0.00 |
| Node pool | DigitalOcean | 1 x `s-4vcpu-8gb`, autoscale 1–2 | 48.00 |
| Block storage | DigitalOcean | Postgres 5 GiB + RabbitMQ 1 GiB at $0.10/GiB | 0.60 |
| VPC, cloud firewall, monitoring | DigitalOcean | Included | 0.00 |
| Container images | GitHub Container Registry | Private images | 0.00 |
| DNS name | DuckDNS | Free sub-domain | 0.00 |
| TLS | Let's Encrypt | Certificate via Traefik | 0.00 |
| OpenTofu state | Git | Encrypted state on the `tfstate` branch | 0.00 |
| Logs, metrics, traces | Grafana Cloud free tier | Existing OpenTelemetry Collector | 0.00 |
| **Total** | | | **≈ 48.60** |

Outbound transfer is included with the node (pooled across the cluster). A second node is billed only while the autoscaler runs it. AI provider usage is outside this estimate.

## Data retention

PostgreSQL and RabbitMQ store their data on DigitalOcean block storage volumes through StatefulSet volume claims on the `do-block-storage-retain` storage class.

- Data is kept across pod restarts, Helm upgrades and rollbacks, `helm uninstall`, and node replacement during DOKS upgrades. A replaced node reattaches the volume, with about a minute of database downtime.
- Data is lost if the volume is deleted. Destroying the cluster deletes its associated volumes too.
- The environment has no backups. A weekly volume snapshot (about $0.30/month for 5 GiB) can be added later.

## Delivery

CI and CD are separate workflows connected only by a completion event and immutable images.

```plantuml
@startuml SecureHub_Preprod_Delivery

title Preprod delivery

start
:push to master;
:00 CI: lint, tests, acceptance;
if (CI succeeded?) then (yes)
  :09 publish-images (workflow_run);
  :diff deployed/preprod..HEAD
   against infrastructure/ci/service-map.json;
  if (deployable change?) then (yes)
    :build changed images :<sha>;
    :Trivy scan, build provenance;
    if (PREPROD_ENABLED = true?) then (yes)
    :push images, upload release manifest;
    :10 deploy to preprod (workflow_run);
    :preflight: deploy secrets and variables set,
     deployer kubeconfig accepted;
    :keep current tags for unchanged services;
    :helm upgrade --atomic;
    :smoke test;
    if (passed?) then (yes)
      :move tag deployed/preprod;
    else (no)
      :helm rollback;
    endif
    else (no)
      :plan-only: nothing pushed or deployed;
    endif
  else (no)
    :no deploy;
  endif
else (no)
  :no deploy;
endif
stop

@enduml
```

| Changed path | Image rebuilt | Workloads rolled |
| --- | --- | --- |
| `backend/**` | `platform` | migration Job, `platform-api`, four workers |
| `frontend/web` files copied by its Dockerfile (`src/**`, `public/**`, `nginx.conf`, build config) | `web` | `web` |
| `services/scanners/runtime.py`, `securehub_messaging.py`, `scanner_telemetry.py` | `semgrep-worker`, `zap-worker` | both scanners |
| `services/scanners/semgrep/**` | `semgrep-worker` | `semgrep-worker` |
| `services/scanners/zap/**` | `zap-worker` | `zap-worker` |
| `infrastructure/kubernetes/**` | none | Helm upgrade with current tags |
| Documentation, tests, compose and workflow files only | none | none |

Because the diff starts at the last successful deploy, a failed deploy is retried by the next run. Migrations run before the new pods start and must stay compatible with the previous release (expand, then contract).

Infrastructure changes under `infrastructure/digitalocean/doks/` run through a separate workflow (`03-infrastructure`). A pull request plans the affected environments: all of them when the shared stack changes, otherwise those whose `values.tfvars` changed. After a merge to `master`, once CI (`01-ci`) passes on that commit, it applies them while `<ENV>_ENABLED` is `true` and only plans them otherwise; a merge that touches none of its paths applies nothing. A manual run plans, applies or (approved destroyers only) destroys one chosen environment.

The repository variable `PREPROD_ENABLED` decides whether preprod can change. With `true`, infra apply and deploys run. With any other value, or unset, preprod is plan-only: preflight, `tofu plan`, image builds and scans, and chart rendering still run, but nothing is applied to DigitalOcean, no image is pushed and nothing is deployed. A manual apply or deploy fails with an "Apply blocked" message. Plan-only mode does not delete the cluster. Every workflow starts with a preflight job that lists any missing secret or variable by name and stops before anything touches DigitalOcean or the cluster. For `08`, the preflight also checks that DigitalOcean accepts the token and that the `tfstate` branch exists.

## Repository layout

```text
infrastructure/
  digitalocean/doks/
    stack/                    all OpenTofu code, shared: VPC, DOKS cluster and node pool, project,
                              firewall (80/443), state encryption
    environments/preprod/     values.tfvars only: region, network range, sizes, maintenance window
  kubernetes/
    charts/securehub/         application chart
    charts/securehub-data/    PostgreSQL and RabbitMQ
    charts/keda/, traefik/    wrapper charts (pinned upstream versions)
    charts/cluster-bootstrap/ namespace, Pod Security labels, network policies, deployer RBAC
    environments/preprod/     per-chart values for preprod
  ci/
    service-map.json          path to image to workload mapping
    actions/detect-changes/   composite action used by workflow 04
  scripts/                    environment-neutral helpers; each takes the environment name
.github/workflows/
  03-infrastructure.yml       OpenTofu plan/apply/destroy for a chosen environment
  04-release.yml              build, scan and publish changed images (once per commit), then deploy (preprod automatically after CI and then workflow 03 succeed)
```

An environment is a folder name: `environments/preprod` under both `digitalocean/doks/` (one `values.tfvars`) and `kubernetes/` (one values file per chart). The code is shared, so environments cannot drift apart structurally. Its GitHub secrets and variables carry the name in capitals as a prefix (`PREPROD_`), so a later `prod` only needs copies of the two folders with its own values, `PROD_*` secrets and variables, and an entry in the workflows' `environment` choices. Workflow files stay in `.github/workflows/` because GitHub only loads them from there. Dockerfiles stay with the service that owns them.

## Access and permissions

| Principal | Scope | Stored in |
| --- | --- | --- |
| DigitalOcean API token (custom scopes, expiring) | create/read/update/delete: kubernetes, vpc, firewall; access_cluster: kubernetes; create/read/update/delete: project; create/read: tag; read: regions, sizes, actions, droplet, block_storage, load_balancer, image, snapshot | Repository secret `PREPROD_DIGITALOCEAN_TOKEN` |
| DuckDNS token | Update the `securehub-preprod` record | Repository secret `PREPROD_DUCKDNS_TOKEN` |
| OpenTofu state passphrase | Encrypts state and plans | Repository secret `PREPROD_TOFU_STATE_PASSPHRASE`, plus an offline copy |
| Kubernetes ServiceAccount `securehub-deployer` | Namespaced Role in `securehub` only | Not stored: workflow 04 builds it for each deploy from a 10-minute admin login (`deployer-kubeconfig.sh`) |
| `GITHUB_TOKEN` | `packages: write` in the release workflow | Issued per run |
| GHCR pull token | `read:packages` | Kubernetes Secret `ghcr-pull` |
| Application secrets | Session, internal token, database, RabbitMQ, AI, Telegram, Cognito | Repository secrets `PREPROD_*`, applied as Kubernetes Secrets |

The repository is private on the GitHub Free plan, which doesn't offer environment secrets or required reviewers there. Preprod secrets are therefore repository secrets with a `PREPROD_` prefix, separate from the existing ones. Infrastructure changes apply only from `master`: automatically after a merge while `PREPROD_ENABLED` is `true`, or through a manual run. No cluster-admin credential is stored in GitHub; the infrastructure workflow requests a short-lived kubeconfig when it installs cluster-scoped charts. The manual setup is in [preprod-one-time-setup.md](../preprod-one-time-setup.md).

### Secret delivery

GitHub repository secrets are the only place secret values live; none are committed to git, encrypted or otherwise. Before each Helm release, the deploy workflow writes them into Kubernetes Secrets (`securehub-app`, `ghcr-pull`, `duckdns`, `grafana-cloud`, `keda-rabbitmq`) with `kubectl apply`. The chart references those Secrets by name only, so values never pass through Helm values and never appear in Helm release history. A hash of the secret data is stamped on the pods, so a changed secret rolls the pods that use it on the next deploy.

`.env.example` remains the catalogue of configuration keys; preprod does not read it or a `.env` file. Non-secret keys are set in the committed preprod values file and delivered as a ConfigMap; secret keys come from the `PREPROD_*` secrets above; `DATABASE_URL` and `RABBITMQ_URL` are assembled from in-cluster service names; `LOCAL_DEMO_PASSWORD`, `MINIO_ROOT_PASSWORD` and `REDIS_URL` are unused in preprod. A unit test fails when `.env.example` gains a key that preprod does not account for.

## Existing environments

| Environment | Relationship to preprod |
| --- | --- |
| Local (`scripts/local_setup/securehub`, `infrastructure/compose.yml`, `infrastructure/local/`) | Unchanged. |
| Render staging (`staging` branch, secrets held in Render, Supabase database) | Unchanged. Preprod workflows run only on `master`, use their own database, and share no secrets with Render. |
| DigitalOcean Droplet (`infrastructure/digitalocean/`) | Unchanged, with separate state. The droplet deploy workflows were removed; deployment goes through workflow `09`. |

Preprod uses its own Cognito app client, Grafana Cloud access token and Telegram bot so that it does not interfere with the other environments.

## Known limits

- One node: a DOKS upgrade causes a short outage while the node is replaced.
- The public address follows the node IP. After a node replacement the site is unreachable for about 5–10 minutes, until the DuckDNS record updates.
- The node exposes ports 80 and 443 directly to the internet; every other inbound port is closed by the cloud firewall.
- Scanners share the node with the API. Scanner NetworkPolicies allow only DNS, the API, RabbitMQ, telemetry and the egress proxy. Only the proxy gets public HTTPS egress, and it checks the live attempt's host allow-list and DNS answers before opening each tunnel.
- The namespace uses the `baseline` Pod Security level because the `web` image runs nginx as root on port 80.
- Backend workers have no readiness probe; Kubernetes restarts them if the process exits.
