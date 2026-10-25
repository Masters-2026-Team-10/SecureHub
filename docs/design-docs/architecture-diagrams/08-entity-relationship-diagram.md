```mermaid
erDiagram

    USERS {
        uuid id PK
        string email UK
        string display_name
        datetime created_at
    }

    PROJECTS {
        uuid id PK
        string name
        datetime created_at
    }

    PROJECT_MEMBERS {
        uuid project_id PK, FK
        uuid user_id PK, FK
        string role
    }

    REPOSITORIES {
        uuid id PK
        uuid project_id FK
        string name
        string clone_url
        string default_branch
        boolean approved
        datetime created_at
    }

    SCAN_REQUESTS {
        uuid id PK
        uuid project_id FK
        string target_type
        string target
        string status
        string idempotency_key
        string request_hash
        string correlation_id
        datetime created_at
        datetime started_at
        datetime completed_at
    }

    SCAN_JOBS {
        uuid id PK
        uuid scan_id FK, UK
        string job_type
        string state
        jsonb target_snapshot
        int attempt_count
        int max_attempts
        uuid current_attempt_id FK
        bigint fencing_counter
        datetime next_attempt_at
        datetime hard_deadline_at
        datetime cancel_requested_at
    }

    SCAN_ATTEMPTS {
        uuid id PK
        uuid job_id FK
        int attempt_number
        string worker_id
        bigint fencing_token
        string state
        datetime lease_expires_at
        datetime started_at
        datetime last_heartbeat_at
        datetime finished_at
        string failure_code
        string failure_reason
    }

    SCAN_ATTEMPT_RESULTS {
        uuid id PK
        uuid attempt_id FK, UK
        string outcome
        string acceptance_status
        jsonb raw_report_json
        jsonb normalized_result_json
        string sha256
        bigint size_bytes
        string failure_code
        datetime received_at
    }

    FINDINGS {
        uuid id PK
        uuid project_id FK
        uuid scan_id FK
        uuid attempt_id FK
        string fingerprint
        string scanner
        string rule_id
        string title
        string severity
        string location
        jsonb evidence
    }

    OUTBOX_EVENTS {
        uuid id PK
        string aggregate_type
        uuid aggregate_id
        string event_type
        int event_version
        string exchange_name
        string routing_key
        jsonb payload
        string status
        int publish_attempts
        datetime available_at
        datetime published_at
        string deduplication_key UK
    }

    INBOX_EVENTS {
        uuid event_id PK
        string consumer_name PK
        string payload_sha256
        datetime processed_at
    }

    USERS ||--o{ PROJECT_MEMBERS : belongs_to
    PROJECTS ||--o{ PROJECT_MEMBERS : has
    PROJECTS ||--o{ REPOSITORIES : contains
    PROJECTS ||--o{ SCAN_REQUESTS : owns
    SCAN_REQUESTS ||--|| SCAN_JOBS : creates
    SCAN_JOBS ||--o{ SCAN_ATTEMPTS : runs
    SCAN_JOBS o|--o| SCAN_ATTEMPTS : current_attempt
    SCAN_ATTEMPTS ||--o| SCAN_ATTEMPT_RESULTS : returns
    SCAN_REQUESTS ||--o{ FINDINGS : produces
    SCAN_ATTEMPTS o|--o{ FINDINGS : imported_from

```

`SCAN_ATTEMPT_RESULTS.raw_report_json` is private evidence stored as PostgreSQL `jsonb`; it is not exposed by a public route. The result row records the canonical JSON SHA-256 digest and byte size. A crashed attempt with no submitted report is represented by `SCAN_ATTEMPTS` only. MinIO/S3 storage is deferred pending a team decision.

The outbox and inbox tables are generic event-processing tables, so their aggregate and event IDs are not foreign keys to a particular domain table. All of these tables currently live in the shared PostgreSQL schema; service-specific databases remain a future separation.
