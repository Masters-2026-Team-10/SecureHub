# DigitalOcean Kubernetes preprod

This document describes the `preprod` environment: SecureHub running on DigitalOcean Kubernetes (DOKS) as one workload per process, provisioned with OpenTofu and delivered by GitHub Actions. It sits alongside the existing environments and does not change them (see [Existing environments](#existing-environments)).

Prices are USD list prices from digitalocean.com/pricing, read on 2026-11-28.

## Deployment view

```plantuml
@startuml SecureHub_DOKS_Preprod

title SecureHub preprod on DigitalOcean Kubernetes

actor User
cloud "Cloudflare (free plan)" as CF {
  node "DNS + TLS\npreprod.<domain>" as Edge
}
cloud "GitHub" as GH {
  artifact "GHCR images\n:<commit-sha>" as GHCR
  node "Actions\n07 infra / 09 publish / 08 deploy" as Actions
}
cloud "Grafana Cloud" as Grafana

node "DigitalOcean sgp1 — VPC 10.40.0.0/20" {
  node "DOKS control plane (managed, free)" as CP
  node "Node pool default — 1 x s-4vcpu-8gb (autoscale 1-2)" {
    package "namespace securehub (PSA baseline, default-deny NetworkPolicy)" {
      component "cloudflared" as Tunnel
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
    }
    package "namespace keda" {
      component "KEDA operator" as KEDA
    }
    component "Grafana Alloy" as Alloy
  }
}

User --> Edge : HTTPS
Edge <-- Tunnel : outbound-only tunnel
Tunnel --> Web : /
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
Alloy ..> Grafana : logs, metrics, traces
Actions ..> GHCR : push
Actions ..> CP : OpenTofu / Helm

@enduml
```

The cluster has no load balancer and no inbound ports. Public traffic arrives through a Cloudflare Tunnel that the `cloudflared` pod opens outbound. The `web` pod keeps proxying `/api/` to `platform:8000`, so the browser stays same-origin.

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
| cloudflared | 64Mi / 128Mi |
| Grafana Alloy | 192Mi / 256Mi |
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
| Ingress, DNS, TLS | Cloudflare free plan | Tunnel + proxied DNS | 0.00 |
| OpenTofu state | Git | Encrypted state on the `tfstate` branch | 0.00 |
| Logs, metrics, traces | Grafana Cloud free tier | Grafana Alloy | 0.00 |
| **Total** | | | **≈ 48.60** |

Outbound transfer is included with the node (pooled across the cluster). A second node is billed only while the autoscaler runs it. AI provider usage is outside this estimate.

## Data retention

PostgreSQL and RabbitMQ store their data on DigitalOcean block storage volumes through StatefulSet volume claims on the `do-block-storage-retain` storage class.

- Data is kept across pod restarts, Helm upgrades and rollbacks, `helm uninstall`, and node replacement during DOKS upgrades. A replaced node reattaches the volume, with about a minute of database downtime.
- Data is lost if the volume is deleted. The cluster is configured not to delete associated volumes when it is destroyed.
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
    :build and push changed images :<sha>;
    :Trivy scan, build provenance;
    :upload release manifest;
    :08 deploy-doks (workflow_run);
    :keep current tags for unchanged services;
    :helm upgrade --atomic;
    :smoke test;
    if (passed?) then (yes)
      :move tag deployed/preprod;
    else (no)
      :helm rollback;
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

Infrastructure changes under `infrastructure/digitalocean/doks/` run through a separate workflow (`07`) that plans on pull requests and applies on `master` after an approval.

## Repository layout

```text
infrastructure/
  digitalocean/doks/          OpenTofu: VPC, DOKS cluster and node pool, project, Cloudflare tunnel and DNS
  kubernetes/
    charts/securehub/         application chart
    charts/keda/              wrapper chart for KEDA (pinned)
    charts/grafana-alloy/     wrapper chart for Grafana Alloy (pinned)
    charts/cluster-bootstrap/ namespaces, Pod Security labels, deployer RBAC
    environments/preprod/     per-chart values for preprod
  ci/
    service-map.json          path to image to workload mapping
    actions/detect-changes/   composite action used by workflow 09
  scripts/                    preprod helper scripts
```

Workflow files stay in `.github/workflows/` because GitHub only loads them from there. Dockerfiles stay with the service that owns them.

## Access and permissions

| Principal | Scope | Stored in |
| --- | --- | --- |
| DigitalOcean API token (custom scopes, expiring) | create/read/update/delete: kubernetes, vpc, project, tag; read: regions, sizes, droplet, block_storage, load_balancer, actions | GitHub Environment `preprod-infra` |
| Cloudflare API token | Account › Cloudflare Tunnel › Edit; Zone › DNS › Edit for one zone | GitHub Environment `preprod-infra` |
| OpenTofu state passphrase | Encrypts state and plans | GitHub Environment `preprod-infra`, plus an offline copy |
| Kubernetes ServiceAccount `securehub-deployer` | Namespaced Role in `securehub` only | GitHub Environment `preprod` |
| `GITHUB_TOKEN` | `packages: write` in the publish workflow | Issued per run |
| GHCR pull token | `read:packages` | Kubernetes Secret `ghcr-pull` |
| Application secrets | Session, internal token, database, RabbitMQ, AI, Telegram, Cognito | GitHub Environment `preprod`, applied as Kubernetes Secrets |

`preprod-infra` requires a reviewer and runs only on `master`. No cluster-admin credential is stored in GitHub; the infrastructure workflow requests a short-lived kubeconfig when it installs cluster-scoped charts.

## Existing environments

| Environment | Relationship to preprod |
| --- | --- |
| Local (`scripts/local_setup/securehub`, `infrastructure/compose.yml`, `infrastructure/local/`) | Unchanged. |
| Render staging (`staging` branch, secrets held in Render, Supabase database) | Unchanged. Preprod workflows run only on `master`, use their own database, and share no secrets with Render. |
| DigitalOcean Droplet (`infrastructure/digitalocean/`, workflows `04` and `05`) | Unchanged, with separate state. |

Preprod uses its own Cognito app client, Grafana Cloud access token and Telegram bot so that it does not interfere with the other environments.

## Known limits

- One node: a DOKS upgrade causes a short outage while the node is replaced.
- Scanners share the node with the API. Isolation relies on NetworkPolicy (scanner egress excludes `10.0.0.0/8` and `169.254.169.254/32`) and per-pod security settings.
- The namespace uses the `baseline` Pod Security level because the `web` image runs nginx as root on port 80.
- Backend workers have no readiness probe; Kubernetes restarts them if the process exits.
