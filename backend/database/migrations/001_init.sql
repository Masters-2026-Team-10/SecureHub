CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL, display_name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS projects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS project_members(project_id uuid REFERENCES projects(id), user_id uuid REFERENCES users(id), role text NOT NULL CHECK(role IN ('OWNER','EDITOR','VIEWER')), PRIMARY KEY(project_id,user_id));
CREATE TABLE IF NOT EXISTS scan_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES projects(id), target_type text NOT NULL, target text NOT NULL, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz);
CREATE TABLE IF NOT EXISTS findings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES projects(id), scan_id uuid NOT NULL REFERENCES scan_requests(id), scanner text NOT NULL, rule_id text NOT NULL, title text NOT NULL, severity text NOT NULL, location text, evidence jsonb NOT NULL DEFAULT '{}', review_state text NOT NULL DEFAULT 'NEEDS_REVIEW', assignee text, UNIQUE(scan_id,scanner,rule_id,location));
CREATE TABLE IF NOT EXISTS comments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), finding_id uuid NOT NULL REFERENCES findings(id), author_id uuid NOT NULL REFERENCES users(id), body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
INSERT INTO users(email,display_name) VALUES ('owner@demo.local','Demo Owner'),('editor@demo.local','Demo Editor'),('viewer@demo.local','Demo Viewer') ON CONFLICT DO NOTHING;
INSERT INTO projects(id,name) VALUES ('00000000-0000-0000-0000-000000000001','SecureHub Demo') ON CONFLICT DO NOTHING;
INSERT INTO project_members(project_id,user_id,role) SELECT '00000000-0000-0000-0000-000000000001',id,CASE WHEN email LIKE 'owner%' THEN 'OWNER' WHEN email LIKE 'editor%' THEN 'EDITOR' ELSE 'VIEWER' END FROM users ON CONFLICT DO NOTHING;

