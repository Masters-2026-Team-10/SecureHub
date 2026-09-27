CREATE TABLE IF NOT EXISTS global_security_documents(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  url text UNIQUE NOT NULL,
  content_type text NOT NULL,
  content_text text NOT NULL,
  content_sha256 text NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS global_security_documents_created_idx
  ON global_security_documents(created_at DESC);
