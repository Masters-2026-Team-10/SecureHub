import "@testing-library/jest-dom/vitest";
import { webcrypto } from "node:crypto";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

// jsdom implements getRandomValues but not WebCrypto's subtle digest, which the
// organization sign-in PKCE challenge needs; Node provides the real one.
vi.stubGlobal("crypto", webcrypto);

const values = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => {
    values.set(key, String(value));
  },
  removeItem: (key: string) => {
    values.delete(key);
  },
  clear: () => {
    values.clear();
  },
});
beforeEach(() => values.clear());
afterEach(() => cleanup());
