-- Cognito sign-in (PR #13): link a verified Cognito identity to a SecureHub user.
-- The Cognito subject is the stable key; email links an existing account once.
ALTER TABLE users ADD COLUMN IF NOT EXISTS cognito_sub text;
CREATE UNIQUE INDEX IF NOT EXISTS users_cognito_sub_uq ON users(cognito_sub) WHERE cognito_sub IS NOT NULL;
