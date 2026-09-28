CREATE TABLE IF NOT EXISTS repositories(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  clone_url text NOT NULL,
  default_branch text NOT NULL DEFAULT 'main',
  provider text NOT NULL DEFAULT 'GITHUB_PUBLIC',
  approved boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(project_id,clone_url)
);
CREATE INDEX IF NOT EXISTS repositories_project_idx ON repositories(project_id,created_at DESC);

