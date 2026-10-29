-- Link verified Cognito identities to local users without storing provider tokens.
ALTER TABLE users ADD COLUMN IF NOT EXISTS cognito_sub text;
CREATE UNIQUE INDEX IF NOT EXISTS users_cognito_sub_uq
  ON users(cognito_sub)
  WHERE cognito_sub IS NOT NULL;
