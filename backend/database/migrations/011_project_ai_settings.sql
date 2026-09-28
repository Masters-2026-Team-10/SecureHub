CREATE TABLE IF NOT EXISTS project_ai_settings(
  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK(provider IN ('ollama','cloudflare','groq','demo')),
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
