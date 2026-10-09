```mermaid
erDiagram

    USER {
        uuid user_id PK
        string email UK
        string display_name
        datetime created_at
    }

    PROJECT {
        uuid project_id PK
        string name
        string description
        datetime created_at
    }

    PROJECT_MEMBER {
        uuid project_member_id PK
        uuid project_id FK
        uuid user_id FK
        string role
        datetime created_at
    }

    PROJECT_REPOSITORY {
        uuid repository_id PK
        uuid project_id FK
        string provider
        string repository_url
        string default_branch
        string credential_ref
        datetime created_at
    }

    DAST_TARGET {
        uuid target_id PK
        uuid project_id FK
        string name
        string base_url
        string status
        datetime created_at
    }

    SCAN {
        uuid scan_id PK
        uuid project_id FK
        uuid repository_id FK
        uuid target_id FK
        string scan_type
        string state
        string commit_sha
        datetime queued_at
        datetime started_at
        datetime completed_at
        datetime created_at
    }

    SCAN_JOB {
        uuid job_id PK
        uuid scan_id FK
        string job_type
        string state
        string worker_id
        bigint fencing_token
        int attempt_count
        datetime lease_expires_at
        datetime created_at
        datetime updated_at
    }

    FINDING {
        uuid finding_id PK
        uuid scan_id FK
        string fingerprint
        string scanner
        string rule_id
        string finding_type
        string severity
        string confidence
        string status
        string file_path
        int line_start
        int line_end
        string title
        text description
        text evidence
        text remediation
        datetime created_at
    }

    OUTBOX_EVENT {
        uuid event_id PK
        string aggregate_type
        uuid aggregate_id
        string event_type
        int event_version
        text payload
        string status
        int publish_attempts
        datetime available_at
        datetime published_at
        datetime created_at
    }

    NOTIFICATION {
        uuid notification_id PK
        uuid project_id FK
        uuid scan_id FK
        uuid user_id FK
        string channel
        string event_type
        string status
        int attempt_count
        datetime sent_at
        datetime created_at
    }

    AI_REQUEST {
        uuid ai_request_id PK
        uuid project_id FK
        uuid scan_id FK
        uuid finding_id FK
        uuid requested_by FK
        string request_type
        string status
        string model
        text result
        string failure_code
        datetime created_at
        datetime completed_at
    }


    USER ||--o{ PROJECT_MEMBER : "has"

    PROJECT ||--o{ PROJECT_MEMBER : "has"
    PROJECT ||--o{ PROJECT_REPOSITORY : "contains"
    PROJECT ||--o{ DAST_TARGET : "authorizes"

    PROJECT ||--o{ SCAN : "has"
    PROJECT_REPOSITORY ||--o{ SCAN : "source"
    DAST_TARGET ||--o{ SCAN : "target"

    SCAN ||--o{ SCAN_JOB : "creates"
    SCAN ||--o{ FINDING : "produces"
    SCAN ||--o{ OUTBOX_EVENT : "produces"

    PROJECT ||--o{ NOTIFICATION : "generates"
    SCAN ||--o{ NOTIFICATION : "triggers"
    USER ||--o{ NOTIFICATION : "receives"

    PROJECT ||--o{ AI_REQUEST : "owns"
    SCAN ||--o{ AI_REQUEST : "summarizes"
    FINDING ||--o{ AI_REQUEST : "explains"
    USER ||--o{ AI_REQUEST : "requests"
```