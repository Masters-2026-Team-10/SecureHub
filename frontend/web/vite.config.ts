import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  build: {
    // Keep images as cacheable files; inlining would put login-only icons in every user's JS.
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        // Framework code changes rarely; keep it in its own long-cached file.
        manualChunks: { vendor: ["react", "react-dom", "react-router"] },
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
});
