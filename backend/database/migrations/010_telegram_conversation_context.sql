ALTER TABLE telegram_connections
  ADD COLUMN IF NOT EXISTS current_project_id uuid REFERENCES projects(id) ON DELETE SET NULL;
