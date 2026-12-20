```mermaid
---
config:
  theme: base
  themeVariables:
    primaryColor: '#DBEAFE'
    primaryTextColor: '#0F172A'
    primaryBorderColor: '#64748B'
    lineColor: '#64748B'
  themeCSS: |
    .er.attributeBoxOdd { fill: #ffffff; }
    .er.attributeBoxEven { fill: #f1f5f9; }
---
erDiagram
    projects ||--o{ project_members : has
    users ||--o{ project_members : joins
    projects ||..o{ invitations : has
    users ||..o{ invitations : invites
    users ||..o{ auth_sessions : authenticates

    projects ||..o{ repositories : contains
    users ||..o{ repositories : creates
    projects ||..o{ scan_profiles : configures
    repositories |o..o{ scan_profiles : targets
    users ||..o{ scan_profiles : creates
    projects ||..o{ scan_requests : receives
    scan_profiles |o..o{ scan_requests : originates
    scan_requests ||..o| scan_jobs : has
    scan_jobs ||..o{ scan_attempts : executes
    scan_attempts |o..o| scan_jobs : current_attempt
    scan_attempts ||..o| scan_attempt_results : produces

    projects ||..o{ findings : contains
    scan_requests ||..o{ findings : yields
    scan_attempts |o..o{ findings : produces
    findings ||..o{ comments : has
    users ||..o{ comments : authors
    projects ||..o{ finding_events : records
    findings ||..o{ finding_events : tracks
    users |o..o{ finding_events : acts

    projects ||..o{ ai_analyses : has
    scan_requests |o..o{ ai_analyses : analyzes_scan
    findings |o..o{ ai_analyses : analyzes_finding
    users ||..o{ ai_analyses : requests
    projects ||..o{ ai_conversations : has
    users ||..o{ ai_conversations : owns
    ai_conversations ||..o{ ai_chat_messages : contains
    projects ||--o| project_ai_settings : configures
    users ||..o{ project_ai_settings : updates
    projects ||--o| project_ai_guardrails : constrains
    users ||..o{ project_ai_guardrails : updates

    projects |o..o{ audit_logs : scopes
    users |o..o{ audit_logs : acts
    projects ||--o{ notification_preferences : has
    users ||--o{ notification_preferences : configures
    projects ||..o{ notifications : has
    users ||..o{ notifications : receives
    users ||--o| telegram_connections : links
    projects |o..o{ telegram_connections : current_project
    notifications ||..o| telegram_deliveries : has
    users ||..o{ telegram_deliveries : receives
    users ||..o{ telegram_link_tokens : generates

    alembic_version {
        varchar version_num PK
    }

    inbox_events {
        uuid event_id PK
        text consumer_name PK
        timestamptz processed_at
        bpchar payload_sha256
    }

    outbox_events {
        uuid id PK
        text aggregate_type
        uuid aggregate_id
        text event_type
        int4 event_version
        text exchange_name
        text routing_key
        jsonb payload
        text status
        timestamptz available_at
        int4 publish_attempts
        text last_error
        timestamptz published_at
        timestamptz created_at
        text deduplication_key UK
        jsonb trace_headers
    }

    projects {
        uuid id PK
        text name
        timestamptz created_at
    }

    users {
        uuid id PK
        text email UK
        text display_name
        timestamptz created_at
        text password_hash
        text cognito_sub UK
    }

    ai_conversations {
        uuid id PK
        uuid project_id FK
        uuid user_id FK
        text title
        timestamptz created_at
        timestamptz updated_at
    }

    audit_logs {
        uuid id PK
        uuid project_id FK
        uuid actor_id FK
        text action
        text resource_type
        text resource_id
        jsonb metadata
        timestamptz created_at
    }

    auth_sessions {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz created_at
        timestamptz last_seen_at
    }

    invitations {
        uuid id PK
        uuid project_id FK
        text email
        text role
        text token_hash UK
        uuid invited_by FK
        timestamptz expires_at
        timestamptz accepted_at
        timestamptz created_at
    }

    notification_preferences {
        uuid project_id PK, FK
        uuid user_id PK, FK
        bool in_app
        bool telegram
        bool scan_completed
        bool high_findings
        timestamptz updated_at
    }

    notifications {
        uuid id PK
        uuid project_id FK
        uuid user_id FK
        text kind
        text title
        text body
        text link
        timestamptz read_at
        timestamptz created_at
    }

    project_ai_guardrails {
        uuid project_id PK, FK
        bool allow_hosted_ai
        bool redact_secrets
        bool require_human_review
        int4 max_findings
        uuid updated_by FK
        timestamptz updated_at
        bool redact_pii
        int4 max_reference_chars
        numeric min_confidence
        int4 monthly_token_budget
        text[] allowed_providers
    }

    project_ai_settings {
        uuid project_id PK, FK
        text provider
        uuid updated_by FK
        timestamptz updated_at
    }

    project_members {
        uuid project_id PK, FK
        uuid user_id PK, FK
        text role
    }

    repositories {
        uuid id PK
        uuid project_id FK, UK
        text name
        text clone_url UK
        text default_branch
        text provider
        bool approved
        uuid created_by FK
        timestamptz created_at
    }

    scan_profiles {
        uuid id PK
        uuid project_id FK
        text scan_type
        text name
        uuid repository_id FK
        text target_url
        text frequency
        int4 schedule_hour
        int4 schedule_day
        bool enabled
        bool authorization_confirmed
        timestamptz next_run_at
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
        text branch
    }

    scan_requests {
        uuid id PK
        uuid project_id FK
        text target_type
        text target
        text status
        timestamptz created_at
        timestamptz completed_at
        text failure_reason
        timestamptz started_at
        text idempotency_key
        text request_hash
        text correlation_id
        uuid source_profile_id FK
    }

    telegram_connections {
        uuid user_id PK, FK
        int8 chat_id UK
        int8 telegram_user_id
        text username
        timestamptz linked_at
        uuid current_project_id FK
    }

    telegram_deliveries {
        uuid id PK
        uuid notification_id FK, UK
        uuid user_id FK
        text status
        int4 attempts
        timestamptz next_attempt_at
        int8 telegram_message_id
        text last_error
        timestamptz sent_at
        timestamptz created_at
    }

    telegram_link_tokens {
        text token_hash PK
        uuid user_id FK
        timestamptz expires_at
        timestamptz used_at
        timestamptz created_at
    }

    ai_chat_messages {
        uuid id PK
        uuid conversation_id FK
        text role
        text content
        text provider
        text model
        jsonb citations
        jsonb usage
        timestamptz created_at
    }

    ai_analyses {
        uuid id PK
        uuid project_id FK
        uuid scan_id FK
        uuid finding_id FK
        uuid requested_by FK
        text provider
        text model
        text status
        jsonb result
        jsonb usage
        text error
        timestamptz created_at
    }

    comments {
        uuid id PK
        uuid finding_id FK
        uuid author_id FK
        text body
        timestamptz created_at
    }

    finding_events {
        uuid id PK
        uuid project_id FK
        uuid finding_id FK
        uuid actor_id FK
        text previous_state
        text new_state
        timestamptz created_at
    }

    findings {
        uuid id PK
        uuid project_id FK
        uuid scan_id FK, UK
        text scanner UK
        text rule_id UK
        text title
        text severity
        text location UK
        jsonb evidence
        text review_state
        text assignee
        timestamptz created_at
        timestamptz updated_at
        timestamptz resolved_at
        uuid attempt_id FK
        text fingerprint
    }

    scan_attempt_results {
        uuid id PK
        uuid attempt_id FK, UK
        text outcome
        text acceptance_status
        jsonb raw_report_json
        jsonb normalized_result_json
        bpchar sha256
        int8 size_bytes
        text media_type
        text format_version
        text failure_code
        timestamptz received_at
    }

    scan_attempts {
        uuid id PK
        uuid job_id FK, UK
        int4 attempt_number UK
        text worker_id
        int8 fencing_token UK
        text state
        timestamptz lease_expires_at
        timestamptz started_at
        timestamptz last_heartbeat_at
        timestamptz finished_at
        text scanner_version
        text parser_version
        int4 exit_code
        text failure_code
        text failure_reason
        timestamptz late_result_received_at
        timestamptz created_at
    }

    scan_jobs {
        uuid id PK
        uuid scan_id FK, UK
        text job_type
        text state
        jsonb target_snapshot
        int4 attempt_count
        int4 max_attempts
        uuid current_attempt_id FK, UK
        int8 fencing_counter
        timestamptz next_attempt_at
        timestamptz hard_deadline_at
        timestamptz cancel_requested_at
        timestamptz created_at
        timestamptz updated_at
    }
```

`SCAN_ATTEMPT_RESULTS.raw_report_json` is private evidence stored as PostgreSQL `jsonb`; it is not exposed by a public route. The result row records the canonical JSON SHA-256 digest and byte size. A crashed attempt with no submitted report is represented by `SCAN_ATTEMPTS` only. MinIO/S3 storage is deferred pending a team decision.

The outbox and inbox tables are generic event-processing tables, so their aggregate and event IDs are not foreign keys to a particular domain table. All of these tables currently live in the shared PostgreSQL schema; service-specific databases remain a future separation.
