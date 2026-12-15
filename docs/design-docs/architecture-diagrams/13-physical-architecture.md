```plantuml
@startuml SecureHub_Physical_Architecture

title SecureHub — Physical Architecture (Target Production)\nDigitalOcean sgp1 | DigitalOcean Kubernetes (DOKS)

top to bottom direction
scale 0.85

skinparam shadowing false
skinparam defaultFontName Arial
skinparam nodesep 30
skinparam ranksep 50
skinparam nodeBackgroundColor #e8f4fd
skinparam rectangleBackgroundColor #ffffff
skinparam artifactBackgroundColor #fff8e1
skinparam componentBackgroundColor #e8f5e9
skinparam databaseBackgroundColor #fff3e0
skinparam cloudBackgroundColor #f8f9fa

' Notation (UML deployment):
'   <<device>> / <<executionEnvironment>>  nodes
'   <<container image>> artifact  ..> <<manifest>>  <<component>>

rectangle "DigitalOcean — Singapore (sgp1)" as digitalocean {

    node "DO DNS\n<<managed service>>\nA record → Load Balancer" as dns
    node "Regional Load Balancer\n<<managed service>>\nTCP 80/443 | health-checked" as lb
    node "DOKS Control Plane\n<<managed service>>\nAPI server | scheduler | cluster autoscaler" as cp

    rectangle "VPC 10.40.0.0/20" as vpc {

        rectangle "DOKS Cluster" as cluster {

            ' =====================================================
            node "Node Pool: pool-platform\n<<device>>\n3–5 × s-4vcpu-8gb | autoscaled" as platform {
                node "Kubernetes / containerd\n<<executionEnvironment>>" as env_platform {

                    rectangle "Public Edge\n<<logical zone>>" as z_edge {
                        artifact "traefik\n<<container image>>" as art_traefik
                        component "Ingress Controller\n<<component>>\nTLS termination" as cmp_ingress
                        artifact "securehub-web\n<<container image>>" as art_web
                        component "React SPA\n<<component>>\nnginx static" as cmp_spa
                    }

                    rectangle "Trusted Control Plane\n<<logical zone>>" as z_control {
                        artifact "securehub-platform\n<<container image>>" as art_platform
                        component "Platform API\n<<component>>\nEdge | Identity/RBAC | Scan\nFindings | AI | Notifications" as cmp_api
                        component "Recovery Role\n<<component>>" as cmp_recovery
                        component "Findings Consumer\n<<component>>" as cmp_findings
                        component "Scan Event Consumer\n<<component>>" as cmp_events
                    }

                    rectangle "Messaging\n<<logical zone>>" as z_messaging {
                        artifact "securehub-platform\n<<container image>>" as art_platform2
                        component "Outbox Relay\n<<component>>" as cmp_relay
                        artifact "rabbitmq 3.13-management\n<<container image>>" as art_rabbit
                        component "RabbitMQ Broker ×3\n<<component>>\nquorum queues | DLQs" as cmp_broker
                    }

                    rectangle "Platform Services\n<<cross-cutting, not a logical zone>>" as z_services {
                        artifact "keda-operator\n<<container image>>" as art_keda
                        component "KEDA Scaler\n<<component>>" as cmp_keda
                        artifact "otel-collector\n<<container image>>" as art_otel
                        component "OTLP Collector\n<<component>>" as cmp_otel
                    }
                }
            }

            ' =====================================================
            node "Node Pool: pool-exec\n<<device>>\n1–4 × s-4vcpu-8gb | taint zone=execution" as execution {
                node "Kubernetes / containerd\n<<executionEnvironment>>" as env_exec {

                    rectangle "Restricted Execution Zone\n<<logical zone>>" as z_exec {
                        artifact "securehub-semgrep-worker\n<<container image>>" as art_semgrep
                        component "SAST Worker × N\n<<component>>\nSemgrep | prefetch 1" as cmp_sast
                        artifact "securehub-zap-worker\n<<container image>>" as art_zap
                        component "DAST Worker × N\n<<component>>\nOWASP ZAP | prefetch 1" as cmp_dast
                        artifact "scanner-egress-proxy\n<<container image>>" as art_proxy
                        component "Scanner Egress Proxy\n<<component>>\nper-attempt host authorization" as cmp_proxy
                    }
                }
            }
        }

    }
}

cloud "Supabase PostgreSQL\n<<external system>>\nSingapore session pooler\nshared schema" as postgres
cloud "Amazon Cognito\n<<external system>>" as cognito
cloud "Cloudflare AI\n<<external system>>\nLLM Provider" as llm
cloud "Telegram Bot API\n<<external system>>" as telegram
cloud "Grafana Cloud\n<<external system>>\nap-southeast-1" as grafana
cloud "Let's Encrypt\n<<external system>>" as acme
cloud "Approved GitHub Repositories\n<<external system>>" as git
cloud "Authorized HTTPS Targets\n<<external system>>" as targets

' ---------------- Layout ----------------
dns -[hidden]right- lb
lb -[hidden]down- cp
z_edge -[hidden]down- z_control
z_control -[hidden]down- z_messaging
z_messaging -[hidden]down- z_services
platform -[hidden]right- execution



@enduml

```

