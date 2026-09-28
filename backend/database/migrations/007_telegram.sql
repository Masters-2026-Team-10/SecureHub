CREATE TABLE IF NOT EXISTS telegram_connections(
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  chat_id bigint UNIQUE NOT NULL,
  telegram_user_id bigint NOT NULL,
  username text,
  linked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS telegram_link_tokens(
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS telegram_deliveries(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid UNIQUE NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','SENDING','SENT','FAILED')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  telegram_message_id bigint,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS telegram_deliveries_pending_idx
  ON telegram_deliveries(status,next_attempt_at);

CREATE OR REPLACE FUNCTION enqueue_telegram_notification() RETURNS trigger AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM notification_preferences p
    JOIN telegram_connections tc ON tc.user_id=p.user_id
    WHERE p.project_id=NEW.project_id AND p.user_id=NEW.user_id AND p.telegram=true
      AND ((NEW.kind IN ('SCAN_COMPLETED','SCAN_FAILED') AND p.scan_completed=true)
        OR (NEW.kind='HIGH_FINDING' AND p.high_findings=true)
        OR NEW.kind NOT IN ('SCAN_COMPLETED','SCAN_FAILED','HIGH_FINDING'))
  ) THEN
    INSERT INTO telegram_deliveries(notification_id,user_id)
    VALUES(NEW.id,NEW.user_id) ON CONFLICT(notification_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS notifications_enqueue_telegram ON notifications;
CREATE TRIGGER notifications_enqueue_telegram
AFTER INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION enqueue_telegram_notification();
