import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { apiRequest, clearCsrfToken } from "../../src/api/client";
import { AuthProvider } from "../../src/auth/AuthProvider";
import { useAuth } from "../../src/auth/useAuth";

const USER = {
  id: "user-1",
  email: "owner@example.com",
  displayName: "Owner",
  provider: "database",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function AuthProbe() {
  const { email, ready } = useAuth();
  return (
    <>
      <span>{ready ? "ready" : "loading"}</span>
      <span>{email || "signed-out"}</span>
    </>
  );
}

afterEach(() => {
  clearCsrfToken();
  vi.restoreAllMocks();
});

it("restores the session and acquires CSRF proof before unsafe requests", async () => {
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) return json(USER);
      if (url.endsWith("/auth/csrf-token"))
        return json({ csrfToken: "restored-proof" });
      return json({ ok: true });
    });

  render(
    <AuthProvider>
      <AuthProbe />
    </AuthProvider>,
  );
  expect(await screen.findByText("owner@example.com")).toBeInTheDocument();
  expect(request.mock.calls.map(([url]) => String(url))).toEqual([
    "/api/v1/auth/me",
    "/api/v1/auth/csrf-token",
  ]);

  await act(async () => {
    await apiRequest("/v1/projects", { method: "POST", body: "{}" });
  });

  const headers = request.mock.calls[2][1]?.headers as Record<string, string>;
  expect(headers["X-CSRF-Token"]).toBe("restored-proof");
});

it("does not acquire CSRF proof when session restoration is unauthenticated", async () => {
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(json({ detail: "authentication required" }, 401));

  render(
    <AuthProvider>
      <AuthProbe />
    </AuthProvider>,
  );
  expect(await screen.findByText("signed-out")).toBeInTheDocument();
  expect(await screen.findByText("ready")).toBeInTheDocument();
  expect(request).toHaveBeenCalledOnce();
  expect(request.mock.calls[0][0]).toBe("/api/v1/auth/me");
});
