CREATE TABLE IF NOT EXISTS project_ai_guardrails(
  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  allow_hosted_ai boolean NOT NULL DEFAULT true,
  redact_secrets boolean NOT NULL DEFAULT true,
  require_human_review boolean NOT NULL DEFAULT true,
  max_findings integer NOT NULL DEFAULT 50 CHECK(max_findings BETWEEN 1 AND 100),
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
