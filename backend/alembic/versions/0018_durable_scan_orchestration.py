"""wrap -- Durable scanner orchestration. Keep this migration additive and re-runnable:
-- the local setup wrapper applies every numbered migration on each startup.

ALTER TABLE scan_requests
  ADD COLUMN IF NOT EXISTS started_at timestamptz,
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS request_hash text,
  ADD COLUMN IF NOT EXISTS correlation_id text;

UPDATE scan_requests
SET status = CASE upper(status)
  WHEN 'PENDING' THEN 'QUEUED'
  WHEN 'COMPLETED' THEN 'SUCCEEDED'
  WHEN 'CANCELED' THEN 'CANCELLED'
  ELSE upper(status)
END
WHERE status <> upper(status)
   OR upper(status) IN ('PENDING', 'COMPLETED', 'CANCELED');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'scan_requests'::regclass
      AND conname = 'scan_requests_status_allowed'
  ) THEN
    ALTER TABLE scan_requests
      ADD CONSTRAINT scan_requests_status_allowed CHECK (
        status IN (
          'QUEUED', 'RUNNING', 'RETRY_WAIT', 'PROCESSING_RESULTS',
          'SUCCEEDED', 'INCOMPLETE', 'FAILED', 'CANCELLATION_REQUESTED', 'CANCELLED'
        )
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS scan_requests_idempotency_key_uq
  ON scan_requests(project_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS scan_requests_project_created_idx
  ON scan_requests(project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS scan_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_id uuid NOT NULL UNIQUE REFERENCES scan_requests(id) ON DELETE CASCADE,
  job_type text NOT NULL CHECK (job_type ~ '^[A-Z][A-Z0-9_-]{1,31}$'),
  state text NOT NULL DEFAULT 'QUEUED' CHECK (
    state IN (
      'QUEUED', 'RUNNING', 'RETRY_WAIT', 'PROCESSING_RESULTS',
      'SUCCEEDED', 'INCOMPLETE', 'FAILED', 'CANCELLATION_REQUESTED', 'CANCELLED'
    )
  ),
  target_snapshot jsonb NOT NULL,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts > 0),
  current_attempt_id uuid,
  fencing_counter bigint NOT NULL DEFAULT 0 CHECK (fencing_counter >= 0),
  next_attempt_at timestamptz,
  hard_deadline_at timestamptz,
  cancel_requested_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS scan_jobs_dispatch_idx
  ON scan_jobs(state, next_attempt_at, created_at)
  WHERE state IN ('QUEUED', 'RETRY_WAIT');

CREATE TABLE IF NOT EXISTS scan_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES scan_jobs(id) ON DELETE CASCADE,
  attempt_number integer NOT NULL CHECK (attempt_number > 0),
  worker_id text NOT NULL,
  fencing_token bigint NOT NULL CHECK (fencing_token > 0),
  state text NOT NULL CHECK (
    state IN ('RUNNING', 'SUCCEEDED', 'INCOMPLETE', 'FAILED', 'TIMED_OUT', 'CANCELLED')
  ),
  lease_expires_at timestamptz NOT NULL,
  started_at timestamptz,
  last_heartbeat_at timestamptz,
  finished_at timestamptz,
  scanner_version text,
  parser_version text,
  exit_code integer,
  failure_code text,
  failure_reason text,
  late_result_received_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(job_id, attempt_number),
  UNIQUE(job_id, fencing_token)
);

CREATE INDEX IF NOT EXISTS scan_attempts_expired_lease_idx
  ON scan_attempts(state, lease_expires_at)
  WHERE state = 'RUNNING';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'scan_jobs'::regclass
      AND conname = 'scan_jobs_current_attempt_fk'
  ) THEN
    ALTER TABLE scan_jobs
      ADD CONSTRAINT scan_jobs_current_attempt_fk
      FOREIGN KEY (current_attempt_id) REFERENCES scan_attempts(id);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS scan_jobs_current_attempt_uq
  ON scan_jobs(current_attempt_id)
  WHERE current_attempt_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS scan_attempt_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL UNIQUE REFERENCES scan_attempts(id) ON DELETE CASCADE,
  outcome text NOT NULL CHECK (outcome IN ('SUCCEEDED', 'INCOMPLETE', 'FAILED', 'CANCELLED')),
  acceptance_status text NOT NULL CHECK (
    acceptance_status IN ('ACCEPTED', 'LATE_SUPERSEDED', 'CANCELLED_NON_AUTHORITATIVE')
  ),
  raw_report_json jsonb NOT NULL,
  normalized_result_json jsonb,
  sha256 char(64) NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
  media_type text NOT NULL DEFAULT 'application/json',
  format_version text NOT NULL DEFAULT 'v1',
  failure_code text,
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS outbox_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_type text NOT NULL,
  aggregate_id uuid NOT NULL,
  event_type text NOT NULL,
  event_version integer NOT NULL CHECK (event_version > 0),
  exchange_name text NOT NULL,
  routing_key text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PUBLISHED')),
  available_at timestamptz NOT NULL DEFAULT now(),
  publish_attempts integer NOT NULL DEFAULT 0 CHECK (publish_attempts >= 0),
  last_error text,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  deduplication_key text NOT NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS outbox_events_due_idx
  ON outbox_events(available_at, created_at)
  WHERE status = 'PENDING' AND published_at IS NULL;

CREATE INDEX IF NOT EXISTS outbox_events_findings_redrive_idx
  ON outbox_events(published_at, created_at)
  WHERE status = 'PUBLISHED' AND event_type IN ('FindingsIngestRequested', 'FindingsIngested');

CREATE TABLE IF NOT EXISTS inbox_events (
  event_id uuid NOT NULL,
  consumer_name text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  payload_sha256 char(64),
  PRIMARY KEY(event_id, consumer_name)
);

ALTER TABLE findings
  ADD COLUMN IF NOT EXISTS attempt_id uuid REFERENCES scan_attempts(id),
  ADD COLUMN IF NOT EXISTS fingerprint text;

CREATE UNIQUE INDEX IF NOT EXISTS findings_attempt_fingerprint_uq
  ON findings(attempt_id, fingerprint)
  WHERE attempt_id IS NOT NULL AND fingerprint IS NOT NULL;

CREATE INDEX IF NOT EXISTS findings_attempt_idx
  ON findings(attempt_id)
  WHERE attempt_id IS NOT NULL;

Revision ID: 0018
Revises: 0017
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0018"
down_revision = '0017'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute('-- Durable scanner orchestration. Keep this migration additive and re-runnable:\n-- the local setup wrapper applies every numbered migration on each startup.\n\nALTER TABLE scan_requests\n  ADD COLUMN IF NOT EXISTS started_at timestamptz,\n  ADD COLUMN IF NOT EXISTS idempotency_key text,\n  ADD COLUMN IF NOT EXISTS request_hash text,\n  ADD COLUMN IF NOT EXISTS correlation_id text;')
    op.execute("UPDATE scan_requests\nSET status = CASE upper(status)\n  WHEN 'PENDING' THEN 'QUEUED'\n  WHEN 'COMPLETED' THEN 'SUCCEEDED'\n  WHEN 'CANCELED' THEN 'CANCELLED'\n  ELSE upper(status)\nEND\nWHERE status <> upper(status)\n   OR upper(status) IN ('PENDING', 'COMPLETED', 'CANCELED');")
    op.execute("DO $$\nBEGIN\n  IF NOT EXISTS (\n    SELECT 1 FROM pg_constraint\n    WHERE conrelid = 'scan_requests'::regclass\n      AND conname = 'scan_requests_status_allowed'\n  ) THEN\n    ALTER TABLE scan_requests\n      ADD CONSTRAINT scan_requests_status_allowed CHECK (\n        status IN (\n          'QUEUED', 'RUNNING', 'RETRY_WAIT', 'PROCESSING_RESULTS',\n          'SUCCEEDED', 'INCOMPLETE', 'FAILED', 'CANCELLATION_REQUESTED', 'CANCELLED'\n        )\n      );\n  END IF;\nEND $$;")
    op.execute('CREATE UNIQUE INDEX IF NOT EXISTS scan_requests_idempotency_key_uq\n  ON scan_requests(project_id, idempotency_key)\n  WHERE idempotency_key IS NOT NULL;')
    op.execute('CREATE INDEX IF NOT EXISTS scan_requests_project_created_idx\n  ON scan_requests(project_id, created_at DESC);')
    op.execute("CREATE TABLE IF NOT EXISTS scan_jobs (\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  scan_id uuid NOT NULL UNIQUE REFERENCES scan_requests(id) ON DELETE CASCADE,\n  job_type text NOT NULL CHECK (job_type ~ '^[A-Z][A-Z0-9_-]{1,31}$'),\n  state text NOT NULL DEFAULT 'QUEUED' CHECK (\n    state IN (\n      'QUEUED', 'RUNNING', 'RETRY_WAIT', 'PROCESSING_RESULTS',\n      'SUCCEEDED', 'INCOMPLETE', 'FAILED', 'CANCELLATION_REQUESTED', 'CANCELLED'\n    )\n  ),\n  target_snapshot jsonb NOT NULL,\n  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),\n  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts > 0),\n  current_attempt_id uuid,\n  fencing_counter bigint NOT NULL DEFAULT 0 CHECK (fencing_counter >= 0),\n  next_attempt_at timestamptz,\n  hard_deadline_at timestamptz,\n  cancel_requested_at timestamptz,\n  created_at timestamptz NOT NULL DEFAULT now(),\n  updated_at timestamptz NOT NULL DEFAULT now()\n);")
    op.execute("CREATE INDEX IF NOT EXISTS scan_jobs_dispatch_idx\n  ON scan_jobs(state, next_attempt_at, created_at)\n  WHERE state IN ('QUEUED', 'RETRY_WAIT');")
    op.execute("CREATE TABLE IF NOT EXISTS scan_attempts (\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  job_id uuid NOT NULL REFERENCES scan_jobs(id) ON DELETE CASCADE,\n  attempt_number integer NOT NULL CHECK (attempt_number > 0),\n  worker_id text NOT NULL,\n  fencing_token bigint NOT NULL CHECK (fencing_token > 0),\n  state text NOT NULL CHECK (\n    state IN ('RUNNING', 'SUCCEEDED', 'INCOMPLETE', 'FAILED', 'TIMED_OUT', 'CANCELLED')\n  ),\n  lease_expires_at timestamptz NOT NULL,\n  started_at timestamptz,\n  last_heartbeat_at timestamptz,\n  finished_at timestamptz,\n  scanner_version text,\n  parser_version text,\n  exit_code integer,\n  failure_code text,\n  failure_reason text,\n  late_result_received_at timestamptz,\n  created_at timestamptz NOT NULL DEFAULT now(),\n  UNIQUE(job_id, attempt_number),\n  UNIQUE(job_id, fencing_token)\n);")
    op.execute("CREATE INDEX IF NOT EXISTS scan_attempts_expired_lease_idx\n  ON scan_attempts(state, lease_expires_at)\n  WHERE state = 'RUNNING';")
    op.execute("DO $$\nBEGIN\n  IF NOT EXISTS (\n    SELECT 1 FROM pg_constraint\n    WHERE conrelid = 'scan_jobs'::regclass\n      AND conname = 'scan_jobs_current_attempt_fk'\n  ) THEN\n    ALTER TABLE scan_jobs\n      ADD CONSTRAINT scan_jobs_current_attempt_fk\n      FOREIGN KEY (current_attempt_id) REFERENCES scan_attempts(id);\n  END IF;\nEND $$;")
    op.execute('CREATE UNIQUE INDEX IF NOT EXISTS scan_jobs_current_attempt_uq\n  ON scan_jobs(current_attempt_id)\n  WHERE current_attempt_id IS NOT NULL;')
    op.execute("CREATE TABLE IF NOT EXISTS scan_attempt_results (\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  attempt_id uuid NOT NULL UNIQUE REFERENCES scan_attempts(id) ON DELETE CASCADE,\n  outcome text NOT NULL CHECK (outcome IN ('SUCCEEDED', 'INCOMPLETE', 'FAILED', 'CANCELLED')),\n  acceptance_status text NOT NULL CHECK (\n    acceptance_status IN ('ACCEPTED', 'LATE_SUPERSEDED', 'CANCELLED_NON_AUTHORITATIVE')\n  ),\n  raw_report_json jsonb NOT NULL,\n  normalized_result_json jsonb,\n  sha256 char(64) NOT NULL,\n  size_bytes bigint NOT NULL CHECK (size_bytes >= 0),\n  media_type text NOT NULL DEFAULT 'application/json',\n  format_version text NOT NULL DEFAULT 'v1',\n  failure_code text,\n  received_at timestamptz NOT NULL DEFAULT now()\n);")
    op.execute("CREATE TABLE IF NOT EXISTS outbox_events (\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  aggregate_type text NOT NULL,\n  aggregate_id uuid NOT NULL,\n  event_type text NOT NULL,\n  event_version integer NOT NULL CHECK (event_version > 0),\n  exchange_name text NOT NULL,\n  routing_key text NOT NULL,\n  payload jsonb NOT NULL,\n  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PUBLISHED')),\n  available_at timestamptz NOT NULL DEFAULT now(),\n  publish_attempts integer NOT NULL DEFAULT 0 CHECK (publish_attempts >= 0),\n  last_error text,\n  published_at timestamptz,\n  created_at timestamptz NOT NULL DEFAULT now(),\n  deduplication_key text NOT NULL UNIQUE\n);")
    op.execute("CREATE INDEX IF NOT EXISTS outbox_events_due_idx\n  ON outbox_events(available_at, created_at)\n  WHERE status = 'PENDING' AND published_at IS NULL;")
    op.execute("CREATE INDEX IF NOT EXISTS outbox_events_findings_redrive_idx\n  ON outbox_events(published_at, created_at)\n  WHERE status = 'PUBLISHED' AND event_type IN ('FindingsIngestRequested', 'FindingsIngested');")
    op.execute('CREATE TABLE IF NOT EXISTS inbox_events (\n  event_id uuid NOT NULL,\n  consumer_name text NOT NULL,\n  processed_at timestamptz NOT NULL DEFAULT now(),\n  payload_sha256 char(64),\n  PRIMARY KEY(event_id, consumer_name)\n);')
    op.execute('ALTER TABLE findings\n  ADD COLUMN IF NOT EXISTS attempt_id uuid REFERENCES scan_attempts(id),\n  ADD COLUMN IF NOT EXISTS fingerprint text;')
    op.execute('CREATE UNIQUE INDEX IF NOT EXISTS findings_attempt_fingerprint_uq\n  ON findings(attempt_id, fingerprint)\n  WHERE attempt_id IS NOT NULL AND fingerprint IS NOT NULL;')
    op.execute('CREATE INDEX IF NOT EXISTS findings_attempt_idx\n  ON findings(attempt_id)\n  WHERE attempt_id IS NOT NULL;')


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
