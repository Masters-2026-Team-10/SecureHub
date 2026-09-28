ALTER TABLE findings ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE findings ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE findings ADD COLUMN IF NOT EXISTS resolved_at timestamptz;
CREATE TABLE IF NOT EXISTS finding_events(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  finding_id uuid NOT NULL REFERENCES findings(id) ON DELETE CASCADE, actor_id uuid REFERENCES users(id),
  previous_state text, new_state text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS finding_events_project_idx ON finding_events(project_id,created_at DESC);
CREATE TABLE IF NOT EXISTS audit_logs(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid REFERENCES projects(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id), action text NOT NULL, resource_type text NOT NULL, resource_id text,
  metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_project_idx ON audit_logs(project_id,created_at DESC);
ALTER TABLE project_ai_guardrails ADD COLUMN IF NOT EXISTS redact_pii boolean NOT NULL DEFAULT true;
ALTER TABLE project_ai_guardrails ADD COLUMN IF NOT EXISTS max_reference_chars integer NOT NULL DEFAULT 3000 CHECK(max_reference_chars BETWEEN 500 AND 10000);
ALTER TABLE project_ai_guardrails ADD COLUMN IF NOT EXISTS min_confidence numeric NOT NULL DEFAULT 0.6 CHECK(min_confidence BETWEEN 0 AND 1);
ALTER TABLE project_ai_guardrails ADD COLUMN IF NOT EXISTS monthly_token_budget integer NOT NULL DEFAULT 100000 CHECK(monthly_token_budget BETWEEN 1000 AND 10000000);
ALTER TABLE project_ai_guardrails ADD COLUMN IF NOT EXISTS allowed_providers text[] NOT NULL DEFAULT ARRAY['ollama','cloudflare','groq','demo'];
