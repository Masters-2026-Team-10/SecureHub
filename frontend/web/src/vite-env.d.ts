/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Optional build-time overrides; the root .env uses the names below. */
  readonly VITE_AUTH_PROVIDER?: string;
  readonly VITE_COGNITO_USER_POOL_ID?: string;
  readonly VITE_COGNITO_USER_POOL_CLIENT_ID?: string;
  readonly VITE_COGNITO_SIGNUP?: string;
  readonly VITE_COGNITO_FORCE_TEST?: string;
  /** Shared with the backend through the repository root .env. */
  readonly AUTH_PROVIDER?: string;
  readonly COGNITO_USER_POOL_ID?: string;
  readonly COGNITO_USER_POOL_CLIENT_ID?: string;
}
