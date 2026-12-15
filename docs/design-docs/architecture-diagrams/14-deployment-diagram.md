```plantuml
@startuml SecureHub_UML_Deployment

top to bottom direction

skinparam shadowing false
skinparam defaultFontName Arial
skinparam nodesep 30
skinparam ranksep 45
skinparam node {
    BackgroundColor SkyBlue
    BorderColor Black
}
skinparam artifact {
    BackgroundColor #e8f4fd
    BorderColor Black
}
skinparam package {
    BackgroundColor #f8f9fa
    BorderColor Gray
}

title SecureHub — UML Deployment Diagram (Target Production)\nDOKS | Namespaces mirror the logical trust zones

' Responsibility: which artifacts run on which execution environments,
' with deployment specifications. Sizing values are targets to be load-tested.

node "DO Load Balancer\n<<device>>" as lb

node "DOKS Node Pool: pool-platform\n3–5 × s-4vcpu-8gb\n<<device>>" as pool_platform {
    node "Kubernetes / containerd\n<<executionEnvironment>>" as env_platform {

        package "Namespace: traefik" as ns_ingress {
            artifact "traefik\n<<Deployment>> replicas 2\nTLS termination\n/ → web | /api → platform-api\n/api/internal not routed" as traefik
        }

        package "Namespace: securehub-edge\nZone: Public Edge" as ns_edge {
            artifact "web\n<<Deployment>> replicas 2\nnginx serves React SPA" as web
        }

        package "Namespace: securehub-control\nZone: Trusted Control Plane" as ns_control {
            artifact "platform-api\n<<Deployment>> replicas 2–6 (HPA)\nPlatform API Edge (session, routing)\nIdentity/RBAC | Scan | Findings | AI | Notifications\nSvc /api/* (public) | Svc /api/internal/* (cluster-only)" as api
            artifact "findings-consumer\n<<Deployment>> replicas 2\nidempotent ingest" as findings
            artifact "scans-events\n<<Deployment>> replicas 2\nfinalize scan | AI follow-up" as events
            artifact "recovery\n<<Deployment>> replicas 1\nlease expiry | retry scheduling" as recovery
            artifact "otel-collector\n<<Deployment>> replicas 1\nOTLP ingest → Grafana Cloud" as otel
        }

        package "Namespace: securehub-messaging\nZone: Messaging" as ns_messaging {
            artifact "outbox-relay\n<<Deployment>> replicas 1\npublisher confirms" as relay
            artifact "rabbitmq\n<<StatefulSet>> replicas 3\nquorum queues + DLQs\nsast | dast | findings.ingest | findings-ingested" as rmq
        }

        package "Namespace: keda" as ns_keda {
            artifact "keda-operator\nScaledObjects: semgrep-worker, zap-worker\ntrigger: queue depth" as keda
        }
    }
}

node "DOKS Node Pool: pool-exec\n1–4 × s-4vcpu-8gb | taint zone=execution\n<<device>>" as pool_exec {
    node "Kubernetes / containerd\n<<executionEnvironment>>" as env_exec {
        package "Namespace: securehub-exec\nZone: Restricted Execution" as ns_exec {
            artifact "semgrep-worker\n<<Deployment>> KEDA-scaled 0..N\nSAST | prefetch 1" as semgrep
            artifact "zap-worker\n<<Deployment>> KEDA-scaled 0..N\nDAST | prefetch 1" as zap
            artifact "scanner-egress-proxy\n<<Deployment>> replicas 2\nper-attempt host authorization" as proxy
        }
    }
}

node "DO Managed PostgreSQL\nprimary + standby | shared schema\n<<device>>" as pg
node "DO Block Storage\n3 × 10 GiB\n<<device>>" as bs
node "LLM Provider\n<<external>>" as llm
node "Grafana Cloud\n<<external>>" as grafana
node "Approved GitHub Repositories\n<<external>>" as git
node "Authorized HTTPS Targets\n<<external>>" as targets

' ---- Ingress ----
lb --> traefik : TCP 80/443
traefik --> web : HTTP
traefik --> api : HTTP /api/*

' ---- Control plane ----
api --> pg : PostgreSQL TLS
findings --> pg : PostgreSQL TLS
events --> pg : PostgreSQL TLS
recovery --> pg : PostgreSQL TLS
events --> api : HTTP /api/internal/ai
api --> llm : HTTPS

' ---- Messaging ----
relay --> pg : poll outbox
relay --> rmq : AMQP publish + confirm
findings --> rmq : AMQP consume
events --> rmq : AMQP consume
rmq ..> bs : PVC ×3
keda ..> rmq : queue depth

' ---- Restricted execution ----
semgrep --> rmq : AMQP consume
zap --> rmq : AMQP consume
semgrep --> api : /api/internal/scanner-jobs\nclaim | heartbeat | result
zap --> api : /api/internal/scanner-jobs\nclaim | heartbeat | result
semgrep --> proxy : HTTPS CONNECT (authenticated)
zap --> proxy : HTTPS CONNECT (authenticated)
proxy --> git : HTTPS clone
proxy --> targets : HTTPS
keda ..> ns_exec : <<scale>>

' ---- Observability ----
api --> otel : OTLP
semgrep --> otel : OTLP
zap --> otel : OTLP
otel --> grafana : OTLP/HTTPS

' ---- Layout ----
ns_ingress -[hidden]down- ns_edge
ns_edge -[hidden]down- ns_control
ns_control -[hidden]down- ns_messaging
pool_platform -[hidden]down- pool_exec

note top of ns_exec
    Zone enforcement: default-deny NetworkPolicy;
    egress only to RabbitMQ, internal API, OTLP collector and
    the scanner egress proxy; public HTTPS (GitHub for SAST,
    allow-listed origins for DAST) only via the proxy;
    no database credentials.
end note

@enduml
```