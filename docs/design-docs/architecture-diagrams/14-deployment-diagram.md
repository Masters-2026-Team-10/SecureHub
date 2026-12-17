```plantuml
@startuml SecureHub_UML_Deployment

title SecureHub — UML Deployment Diagram (Target Production)\nDOKS | Kubernetes Workload Placement

top to bottom direction

skinparam shadowing false
skinparam defaultFontName Arial
skinparam nodesep 30
skinparam ranksep 40

skinparam node {
    BackgroundColor #e8f4fd
    BorderColor #444444
}

skinparam artifact {
    BackgroundColor #fff8e1
    BorderColor #444444
}

skinparam package {
    BackgroundColor #f8f9fa
    BorderColor #888888
}

node "DigitalOcean DOKS Cluster\n<<device>>" as cluster {

    node "pool-platform\n3–5 × s-4vcpu-8gb\n<<device>>" as platform {

        node "Kubernetes / containerd\n<<executionEnvironment>>" as env_platform {

            package "Namespace: traefik" {
                artifact "traefik\n<<container image>>\nDeployment × 2" as traefik
            }

            package "Namespace: securehub-edge" {
                artifact "securehub-web\n<<container image>>\nDeployment × 2" as web
            }

            package "Namespace: securehub-control" {
                artifact "securehub-platform\n<<container image>>" as platform_img

                artifact "platform-api\n<<Deployment>>\nReplicas 2–6 | HPA" as api
                artifact "findings-consumer\n<<Deployment>>\nReplicas 2" as findings
                artifact "scans-events\n<<Deployment>>\nReplicas 2" as events
                artifact "recovery\n<<Deployment>>\nReplica 1" as recovery
            }

            package "Namespace: securehub-messaging" {
                artifact "outbox-relay\n<<Deployment>>\nReplica 1" as relay

                artifact "rabbitmq:3.13-management\n<<container image>>" as rabbit_img

                artifact "rabbitmq\n<<StatefulSet>>\nReplicas 3 | Quorum queues" as rabbit
            }

            package "Namespace: keda" {
                artifact "keda-operator\n<<Deployment>>\nScaledObjects" as keda
            }

            package "Namespace: observability" {
                artifact "otel-collector\n<<Deployment>>\nReplica 1" as otel
            }
        }
    }

    node "pool-exec\n1–4 × s-4vcpu-8gb\nTaint: zone=execution:NoSchedule\n<<device>>" as execution {

        node "Kubernetes / containerd\n<<executionEnvironment>>" as env_exec {

            package "Namespace: securehub-exec" {

                artifact "securehub-semgrep-worker\n<<container image>>" as semgrep_img
                artifact "semgrep-worker\n<<Deployment>>\nKEDA-scaled 0..N" as semgrep

                artifact "securehub-zap-worker\n<<container image>>" as zap_img
                artifact "zap-worker\n<<Deployment>>\nKEDA-scaled 0..N" as zap

                artifact "scanner-egress-proxy\n<<container image>>" as proxy_img
                artifact "scanner-egress-proxy\n<<Deployment>>\nReplicas 2" as proxy
            }
        }
    }
}

cloud "Supabase\n<<managed service>>\nPostgreSQL" as db

cloud "External Services" as external {
    artifact "Cloudflare AI" as llm
    artifact "Telegram Bot API" as telegram
    artifact "Grafana Cloud" as grafana
    artifact "GitHub / Authorized Targets" as targets
}

node "DO Block Storage\n<<device>>\n3 × 10 GiB PVC" as storage

' Artifact-to-workload relationships
platform_img ..> api : image
platform_img ..> findings : image
platform_img ..> events : image
platform_img ..> recovery : image
platform_img ..> relay : image

rabbit_img ..> rabbit : image

semgrep_img ..> semgrep : image
zap_img ..> zap : image
proxy_img ..> proxy : image

' Deployment dependencies
api --> db : PostgreSQL TLS
api --> llm : HTTPS
api --> telegram : HTTPS

findings --> db
events --> db
recovery --> db
relay --> db

relay --> rabbit : AMQP
findings --> rabbit : AMQP
events --> rabbit : AMQP

semgrep --> rabbit : AMQP
zap --> rabbit : AMQP

semgrep --> api : Internal HTTPS
zap --> api : Internal HTTPS

semgrep --> proxy : HTTPS CONNECT
zap --> proxy : HTTPS CONNECT

proxy --> targets : HTTPS

keda --> rabbit : Queue depth
rabbit ..> storage : PVC

api --> otel : OTLP
semgrep --> otel : OTLP
zap --> otel : OTLP
otel --> grafana : OTLP/HTTPS

note right of execution
  **Execution isolation**
  - Default-deny NetworkPolicy
  - Dedicated tainted node pool
  - No database credentials
  - No direct external scanning
end note

note bottom of cluster
  **Deployment assumptions**
  - Node pool capacity is a target.
  - KEDA controls worker replica counts.
  - Kubernetes cluster autoscaler controls node capacity.
  - Recovery uses a database advisory lock.
end note

@enduml

```
