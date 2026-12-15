```plantuml

@startuml SecureHub_Physical_Architecture

title SecureHub — Physical Architecture (Target Production)\nDigitalOcean sgp1 | DigitalOcean Kubernetes (DOKS)\nRealizes: "SecureHub Scanner Architecture" (logical view)

skinparam shadowing false
skinparam defaultFontName Arial
skinparam nodesep 40
skinparam ranksep 60
skinparam nodeBackgroundColor #e8f4fd
skinparam rectangleBackgroundColor #ffffff
skinparam databaseBackgroundColor #fff3e0
skinparam cloudBackgroundColor #f8f9fa

' ==========================================================
' Responsibility of this view:
'   WHERE the system runs and HOW it is connected.
'   Infrastructure resources, network segments, trust perimeters,
'   managed services, capacity and scaling mechanisms.
'   (Software artifacts and replica counts: see Deployment diagram.)
' ==========================================================

actor "Users" as users

cloud "Public Internet" as internet {
    cloud "Approved GitHub Repositories\n(read-only source)" as git
    cloud "Authorized HTTPS Targets\n(allow-listed DAST targets)" as targets
}

cloud "GitHub (SaaS)" as github {
    node "GitHub Actions\nCI/CD runner" as actions
    artifact "GHCR\nghcr.io/masters-2026-team-10" as ghcr
}

cloud "Let's Encrypt\nACME CA" as acme
cloud "LLM Provider\n(Cloudflare AI)" as llm
cloud "Grafana Cloud\nap-southeast-1" as grafana
cloud "Amazon Cognito\nidentity provider" as cognito
cloud "Telegram Bot API" as telegram

cloud "DigitalOcean — region sgp1" as digitalocean {

    node "DO DNS\nA record → Load Balancer" as dns

    node "DOKS Control Plane\n<<managed, HA>>\nAPI server | scheduler | cluster autoscaler" as doks_cp

    rectangle "VPC 10.40.0.0/20\nPod CIDR 10.244.0.0/16 | Service CIDR 10.245.0.0/16" as vpc {

        node "Regional Load Balancer\nTCP 80/443 → Traefik NodePort\nhealth-checked" as lb

        node "Node Pool: pool-platform\n3–5 × s-4vcpu-8gb (cluster-autoscaled)\nPod anti-affinity across nodes" as pool_platform {
            rectangle "Public Edge\nReact SPA | Platform API Edge" as z_edge
            rectangle "Trusted Control Plane\nIdentity/RBAC | Scan | Findings | AI | Notifications\nRecovery | Findings Consumer | Scan Event Consumer" as z_control
            rectangle "Messaging\nTransactional Outbox Relay\nRabbitMQ cluster (3 quorum members)" as z_messaging
            rectangle "Observability\nOpenTelemetry Collector (OTLP ingest)" as z_obs
        }

        node "Node Pool: pool-exec\n1–4 × s-4vcpu-8gb (cluster-autoscaled)\nTaint: zone=execution:NoSchedule" as pool_exec {
            rectangle "Restricted Execution Zone\nSAST Workers × N (Semgrep)\nDAST Workers × N (OWASP ZAP)\nNo database credentials" as z_exec
            rectangle "Scanner Egress Proxy\nper-attempt host authorization" as z_proxy
        }

        database "DO Managed PostgreSQL\nPrimary + standby (HA) | connection pool\nPITR backups | private VPC endpoint\nOne shared schema" as pg
    }

    database "DO Block Storage\n3 × 10 GiB volumes\nstorageClass do-block-storage-retain\n(RabbitMQ quorum members)" as bs
}

' ---------- Ingress path ----------
users --> dns : DNS lookup
users --> lb : HTTPS 443
lb --> z_edge : TCP 80/443 via NodePort\n(Traefik TLS termination)

' ---------- Data plane paths (mirror logical flows) ----------
z_control --> pg : PostgreSQL TLS\n(state, results, findings, inbox/outbox)
z_messaging --> pg : PostgreSQL TLS\n(outbox poll, relay role only)
z_messaging -- bs : ReadWriteOnce PVC ×3
z_exec --> z_messaging : AMQP 5672\n(consume SAST/DAST work)
z_exec --> z_control : internal claim / heartbeat / result\n(cluster-internal only)
z_exec --> z_proxy : HTTPS CONNECT\n(authenticated, per-attempt)
z_proxy --> git : TCP 443\nread-only clone (SAST)
z_proxy --> targets : TCP 443\nallow-listed (DAST)
z_control --> llm : HTTPS 443
z_control --> cognito : OIDC / session validation
z_control --> telegram : HTTPS 443 (Bot API)
z_control --> z_obs : OTLP
z_exec --> z_obs : OTLP
pool_platform --> acme : ACME challenge
pool_platform --> grafana : OTLP/HTTPS

' ---------- Management & CI/CD ----------
actions --> ghcr : docker push
actions --> doks_cp : Helm / kubectl / OpenTofu\n(HTTPS, DO API token)
ghcr ..> pool_platform : image pull
ghcr ..> pool_exec : image pull
doks_cp ..> pool_platform : manages / autoscales
doks_cp ..> pool_exec : manages / autoscales

note top of z_exec
    Isolation of the Restricted Execution Zone (logical trust zone):
    - dedicated, tainted node pool (no co-tenancy with control plane)
    - default-deny NetworkPolicy; FQDN egress allow-list
    - blocked egress: VPC CIDR, pod/service CIDR, 169.254.169.254
    - only reachable services: RabbitMQ, internal Scan API, OTLP collector
end note

note bottom of pg
    Managed service replaces the preprod external Supabase instance.
    Trusted sources = this DOKS cluster only; no public endpoint.
    Backups are managed by the provider (daily + PITR).
end note

note right of lb
    Replaces preprod hostPort + DuckDNS: the public address is a stable
    load-balancer IP, so no dynamic DNS updater is required.
    Worker nodes accept inbound traffic only from the load balancer
    and the VPC (cloud firewall).
end note

note top of doks_cp
    Two distinct scaling mechanisms:
    - KEDA (in cluster) scales scanner worker PODS on queue depth.
    - DOKS cluster autoscaler adds/removes NODES in response to
      unschedulable pods (pool-exec: 1–4 nodes).
    DOKS nodes of a pool share one datacenter (sgp1): HA is node-level,
    not availability-zone-level.
end note

@enduml

```

