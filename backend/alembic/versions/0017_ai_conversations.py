"""wrap CREATE TABLE IF NOT EXISTS ai_conversations(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Security conversation',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_conversations_user_project_idx
  ON ai_conversations(user_id,project_id,updated_at DESC);

CREATE TABLE IF NOT EXISTS ai_chat_messages(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK(role IN ('user','assistant')),
  content text NOT NULL,
  provider text,
  model text,
  citations jsonb NOT NULL DEFAULT '[]',
  usage jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_chat_messages_conversation_idx
  ON ai_chat_messages(conversation_id,created_at);

Revision ID: 0017
Revises: 0016
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0017"
down_revision = '0016'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE TABLE IF NOT EXISTS ai_conversations(\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,\n  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  title text NOT NULL DEFAULT 'Security conversation',\n  created_at timestamptz NOT NULL DEFAULT now(),\n  updated_at timestamptz NOT NULL DEFAULT now()\n);")
    op.execute('CREATE INDEX IF NOT EXISTS ai_conversations_user_project_idx\n  ON ai_conversations(user_id,project_id,updated_at DESC);')
    op.execute("CREATE TABLE IF NOT EXISTS ai_chat_messages(\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  conversation_id uuid NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,\n  role text NOT NULL CHECK(role IN ('user','assistant')),\n  content text NOT NULL,\n  provider text,\n  model text,\n  citations jsonb NOT NULL DEFAULT '[]',\n  usage jsonb NOT NULL DEFAULT '{}',\n  created_at timestamptz NOT NULL DEFAULT now()\n);")
    op.execute('CREATE INDEX IF NOT EXISTS ai_chat_messages_conversation_idx\n  ON ai_chat_messages(conversation_id,created_at);')


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
