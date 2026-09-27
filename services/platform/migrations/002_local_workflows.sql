CREATE TABLE IF NOT EXISTS invitations(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL CHECK(role IN ('OWNER','EDITOR','VIEWER')),
  token_hash text UNIQUE NOT NULL,
  invited_by uuid NOT NULL REFERENCES users(id),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS invitations_project_idx ON invitations(project_id,created_at DESC);
CREATE TABLE IF NOT EXISTS notification_preferences(
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  in_app boolean NOT NULL DEFAULT true,
  telegram boolean NOT NULL DEFAULT false,
  scan_completed boolean NOT NULL DEFAULT true,
  high_findings boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(project_id,user_id)
);
CREATE TABLE IF NOT EXISTS notifications(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  link text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications(user_id,created_at DESC);
INSERT INTO notification_preferences(project_id,user_id)
SELECT m.project_id,m.user_id FROM project_members m ON CONFLICT DO NOTHING;
INSERT INTO notifications(project_id,user_id,kind,title,body,link)
SELECT m.project_id,m.user_id,'WELCOME','Welcome to SecureHub','Your local notification center is ready. Scanner completion notifications will appear here after orchestration is connected.','/'
FROM project_members m
WHERE NOT EXISTS (SELECT 1 FROM notifications n WHERE n.project_id=m.project_id AND n.user_id=m.user_id AND n.kind='WELCOME');
