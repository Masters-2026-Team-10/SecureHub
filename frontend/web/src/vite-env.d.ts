/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Optional build-time overrides; the root .env uses the names below. */
  readonly VITE_AUTH_PROVIDER?: string;
  readonly VITE_COGNITO_USER_POOL_ID?: string;
  readonly VITE_COGNITO_USER_POOL_CLIENT_ID?: string;
  readonly VITE_COGNITO_SIGNUP?: string;
  /** `true` shows "Continue with your organization" (Cognito + Google). */
  readonly VITE_COGNITO_GOOGLE_LOGIN?: string;
  /** Optional hosted-UI domain; derived from the pool ID when empty. */
  readonly VITE_COGNITO_DOMAIN?: string;
  readonly VITE_COGNITO_FORCE_TEST?: string;
  /** Shared with the backend through the repository root .env. */
  readonly AUTH_PROVIDER?: string;
  readonly COGNITO_USER_POOL_ID?: string;
  readonly COGNITO_USER_POOL_CLIENT_ID?: string;
}
