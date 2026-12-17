```plantuml

@startuml SecureHub_Physical_Architecture

title SecureHub — Physical Architecture (Target Production)\nDigitalOcean Singapore | DOKS | Supabase

top to bottom direction

skinparam shadowing false
skinparam defaultFontName Arial
skinparam nodesep 35
skinparam ranksep 45
skinparam componentStyle rectangle

actor "Users" as users

cloud "Internet" as internet

rectangle "DigitalOcean — Singapore (sgp1)" as do {

    node "Regional Load Balancer\n<<managed service>>\nTCP 80/443" as lb

    rectangle "VPC 10.40.0.0/20" as vpc {

        node "DOKS Cluster\n<<managed service>>" as doks {

            node "Platform Node Pool\n3–5 × s-4vcpu-8gb\n<<device>>" as platform {

                rectangle "Public Edge" as edge {
                    component "Traefik\nIngress Controller" as ingress
                    component "React SPA\nWeb Server" as web
                }

                rectangle "Trusted Control Plane" as control {
                    component "Platform API\nIdentity | Scans | Findings\nAI | Notifications" as api
                    component "Background Services\nConsumers | Recovery | Outbox Relay" as background
                }

                rectangle "Messaging" as messaging {
                    component "RabbitMQ\n3-node cluster\nAMQP :5672" as rabbit
                }

                rectangle "Platform Services" as services {
                    component "KEDA" as keda
                    component "OTel Collector" as otel
                }
            }

            node "Execution Node Pool\n1–4 × s-4vcpu-8gb\n<<device>>" as execution {

                rectangle "Restricted Execution Zone" as restricted {
                    component "SAST Workers\nSemgrep" as sast
                    component "DAST Workers\nOWASP ZAP" as dast
                    component "Scanner Egress Proxy" as proxy
                }
            }
        }

        database "DO Block Storage\n3 × 10 GiB\nRabbitMQ persistent volumes" as storage
    }
}

database "Supabase PostgreSQL\nManaged Database\nTLS :5432" as db

cloud "External Integrations" as external {
    component "Cloudflare AI" as llm
    component "Telegram Bot API" as telegram
    component "Grafana Cloud" as grafana
    component "GitHub Repositories" as github
    component "Authorized Scan Targets" as targets
    component "Let's Encrypt" as acme
}

users --> internet
internet --> lb : HTTPS
lb --> ingress : TCP 80/443

ingress --> web : HTTP
ingress --> api : HTTP /api/*

api --> db : PostgreSQL TLS
background --> db : PostgreSQL TLS

api --> rabbit : AMQP
background --> rabbit : AMQP
sast --> rabbit : AMQP
dast --> rabbit : AMQP
keda --> rabbit : Queue depth

sast --> api : Internal HTTPS API
dast --> api : Internal HTTPS API

sast --> proxy : HTTPS CONNECT
dast --> proxy : HTTPS CONNECT

proxy --> github : HTTPS
proxy --> targets : HTTPS

api --> llm : HTTPS
api --> telegram : HTTPS

api --> otel : OTLP
sast --> otel : OTLP
dast --> otel : OTLP
otel --> grafana : OTLP/HTTPS

rabbit ..> storage : Persistent volumes
ingress --> acme : ACME HTTP-01

note bottom of execution
  Restricted execution:
  - Default-deny network policy
  - No database credentials
  - External scanning through egress proxy
  - Dedicated node pool
end note

@enduml

```
