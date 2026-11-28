import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // One configuration file: the repository root .env that the backend and
  // Docker Compose already read. Tests keep Vite's default env directory so
  // they never depend on a developer's local .env.
  ...(mode === "test" ? {} : { envDir: "../.." }),
  // Expose only the selected provider and the public pool identifiers. Every
  // other root .env value (database URL, session secret) stays server-side.
  envPrefix: [
    "VITE_",
    "AUTH_PROVIDER",
    "COGNITO_USER_POOL_ID",
    "COGNITO_USER_POOL_CLIENT_ID",
  ],
  build: {
    // Keep images as cacheable files; inlining would put login-only icons in every user's JS.
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        // Framework code changes rarely; keep it in its own long-cached file.
        // Cognito SDK chunks load on demand and stay within per-chunk budgets.
        manualChunks(id) {
          const norm = id.replace(/\\/g, "/");
          if (
            norm.includes("/node_modules/react/") ||
            norm.includes("/node_modules/react-dom/") ||
            norm.includes("/node_modules/react-router/") ||
            norm.includes("/node_modules/scheduler/")
          ) {
            return "vendor";
          }
          if (
            norm.includes("@aws-amplify/core") ||
            norm.includes("@aws-crypto") ||
            norm.includes("/node_modules/tslib/") ||
            norm.includes("/node_modules/uuid/")
          ) {
            return "amplify-core";
          }
          if (
            norm.includes("@aws-amplify/auth") ||
            norm.includes("/node_modules/aws-amplify/dist/") ||
            norm.includes("/src/auth/cognitoSdk")
          ) {
            return "amplify-auth";
          }
          // Browser tracing loads only when enabled and idle; two chunks keep
          // each within the per-chunk budget.
          if (
            norm.includes("@opentelemetry/exporter-") ||
            norm.includes("@opentelemetry/otlp-") ||
            norm.includes("@opentelemetry/instrumentation") ||
            norm.includes("/node_modules/web-vitals/")
          ) {
            return "otel-export";
          }
          if (norm.includes("/node_modules/@opentelemetry/")) {
            return "otel-sdk";
          }
          return undefined;
        },
      },
    },
  },
  server: {
    proxy: { "/api": "http://127.0.0.1:8080" },
  },
  test: {
    environment: "jsdom",
    include: ["tests/unit/**/*.test.{ts,tsx}"],
    setupFiles: ["./tests/unit/setup.ts"],
  },
}));
