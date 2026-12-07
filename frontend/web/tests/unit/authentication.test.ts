import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  acquireCsrfToken,
  apiRequest,
  clearCsrfToken,
} from "../../src/api/client";
import { authenticationApi } from "../../src/api/endpoints/authentication";

const SESSION = {
  user: { id: "user-1", email: "owner@example.com", displayName: "Owner" },
  expiresAt: "2026-12-01T00:00:00Z",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => clearCsrfToken());
afterEach(() => {
  clearCsrfToken();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("browser CSRF session lifecycle", () => {
  it("acquires proof after login and sends it on the next unsafe request", async () => {
    vi.stubEnv("VITE_AUTH_PROVIDER", "database");
    const request = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.endsWith("/auth/login")) return json(SESSION);
        if (url.endsWith("/auth/csrf-token"))
          return json({ csrfToken: "login-proof" });
        return json({ ok: true });
      });

    await expect(
      authenticationApi.login("owner@example.com", "password123"),
    ).resolves.toMatchObject({ kind: "session" });
    await apiRequest("/v1/projects", { method: "POST", body: "{}" });

    const loginHeaders = request.mock.calls[0][1]?.headers as Record<
      string,
      string
    >;
    expect(loginHeaders["X-CSRF-Token"]).toBeUndefined();
    expect(request.mock.calls[1][0]).toBe("/api/v1/auth/csrf-token");
    const projectHeaders = request.mock.calls[2][1]?.headers as Record<
      string,
      string
    >;
    expect(projectHeaders["X-CSRF-Token"]).toBe("login-proof");
  });

  it("clears proof on logout and acquires a new proof for the next session", async () => {
    vi.stubEnv("VITE_AUTH_PROVIDER", "database");
    let tokenRequests = 0;
    const request = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.endsWith("/auth/csrf-token")) {
          tokenRequests += 1;
          return json({ csrfToken: `proof-${tokenRequests}` });
        }
        if (url.endsWith("/auth/logout"))
          return new Response(null, { status: 204 });
        if (url.endsWith("/auth/login")) return json(SESSION);
        return json({ ok: true });
      });

    await acquireCsrfToken();
    await authenticationApi.logout();
    await authenticationApi.login("owner@example.com", "password123");
    await apiRequest("/v1/projects", { method: "POST", body: "{}" });

    const logoutHeaders = request.mock.calls[1][1]?.headers as Record<
      string,
      string
    >;
    const loginHeaders = request.mock.calls[2][1]?.headers as Record<
      string,
      string
    >;
    const projectHeaders = request.mock.calls[4][1]?.headers as Record<
      string,
      string
    >;
    expect(logoutHeaders["X-CSRF-Token"]).toBe("proof-1");
    expect(loginHeaders["X-CSRF-Token"]).toBeUndefined();
    expect(projectHeaders["X-CSRF-Token"]).toBe("proof-2");
    expect(tokenRequests).toBe(2);
  });
});
