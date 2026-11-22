/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Test-only switch that lets unit tests exercise the Cognito path. */
  readonly VITE_COGNITO_FORCE_TEST?: string;
  /** Shared with the backend through the repository root .env. */
  readonly AUTH_PROVIDER?: string;
  readonly COGNITO_USER_POOL_ID?: string;
  readonly COGNITO_USER_POOL_CLIENT_ID?: string;
}
