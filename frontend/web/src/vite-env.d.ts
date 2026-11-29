/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Test-only switch that lets unit tests exercise the Cognito path. */
  readonly VITE_COGNITO_FORCE_TEST?: string;
  /** Shared with the backend through the repository root .env. */
  readonly AUTH_PROVIDER?: string;
  readonly COGNITO_USER_POOL_ID?: string;
  readonly COGNITO_USER_POOL_CLIENT_ID?: string;
  /** "true" loads browser tracing after the page is idle; off by default. */
  readonly VITE_OTEL_ENABLED?: string;
  /** Fraction of page sessions traced, 0 to 1. Defaults to 1. */
  readonly VITE_OTEL_SAMPLE_RATE?: string;
}
