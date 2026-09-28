CREATE TABLE IF NOT EXISTS security_documents(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  url text NOT NULL,
  content_type text NOT NULL,
  content_text text NOT NULL,
  content_sha256 text NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(project_id,url)
);
CREATE INDEX IF NOT EXISTS security_documents_project_idx ON security_documents(project_id,created_at DESC);
