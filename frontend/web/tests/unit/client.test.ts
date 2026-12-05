import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  acquireCsrfToken,
  apiRequest,
  clearCsrfToken,
} from "../../src/api/client";

afterEach(() => {
  clearCsrfToken();
  vi.restoreAllMocks();
});

describe("apiRequest", () => {
  it("uses the HttpOnly cookie credential mode", async () => {
    const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(apiRequest<{ ok: boolean }>("/v1/example")).resolves.toEqual({
      ok: true,
    });
    expect(request).toHaveBeenCalledWith(
      "/api/v1/example",
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("acquires and sends CSRF proof on unsafe requests", async () => {
    const request = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: "csrf-proof" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    await expect(
      apiRequest("/v1/example", { method: "POST", body: "{}" }),
    ).resolves.toEqual({ ok: true });

    expect(request).toHaveBeenNthCalledWith(
      1,
      "/api/v1/auth/csrf-token",
      expect.objectContaining({ credentials: "include" }),
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      "/api/v1/example",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "X-CSRF-Token": "csrf-proof" }),
      }),
    );
  });

  it("does not acquire CSRF proof for safe or bearer-authenticated requests", async () => {
    const request = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

    await apiRequest("/v1/example");
    await apiRequest("/v1/example", {
      method: "POST",
      headers: { Authorization: "Bearer cli-token" },
    });

    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][1]?.headers).not.toEqual(
      expect.objectContaining({ "X-CSRF-Token": expect.any(String) }),
    );
  });

  it("sends existing browser proof when a bearer header is also present", async () => {
    const request = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: "csrf-proof" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    await acquireCsrfToken();
    await apiRequest("/v1/example", {
      method: "POST",
      headers: { Authorization: "Bearer cli-token" },
    });

    expect(request).toHaveBeenNthCalledWith(
      2,
      "/api/v1/example",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer cli-token",
          "X-CSRF-Token": "csrf-proof",
        }),
      }),
    );
  });

  it("translates a safe API error response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Not permitted" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(apiRequest("/v1/example")).rejects.toEqual(
      new ApiError("Not permitted", 403),
    );
  });

  it("shows the first validation message instead of the status text", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          detail: [{ loc: ["body", "email"], msg: "String too short" }],
        }),
        {
          status: 422,
          statusText: "Unprocessable Entity",
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    await expect(apiRequest("/v1/example")).rejects.toMatchObject({
      message: "String too short",
      status: 422,
    });
  });

  it("classifies network and rate-limit failures", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: "Slow down" }), { status: 429 }),
      );
    await expect(apiRequest("/v1/example")).rejects.toMatchObject({
      kind: "network",
      status: null,
    });
    await expect(apiRequest("/v1/example")).rejects.toMatchObject({
      kind: "rate-limit",
      status: 429,
    });
  });

  it("shares one token acquisition across concurrent unsafe requests", async () => {
    let finishToken: ((response: Response) => void) | undefined;
    const request = vi
      .spyOn(globalThis, "fetch")
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finishToken = resolve;
          }),
      )
      .mockImplementation(
        async () =>
          new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
      );

    const first = apiRequest("/v1/example", { method: "POST" });
    const second = apiRequest("/v1/example", { method: "POST" });
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    finishToken?.(
      new Response(JSON.stringify({ csrfToken: "csrf-proof" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await Promise.all([first, second]);

    expect(
      request.mock.calls.filter(([url]) => String(url).endsWith("/csrf-token")),
    ).toHaveLength(1);
        const protectedCalls = request.mock.calls.filter(
      ([url]) => String(url) === "/api/v1/example",
    );
    expect(protectedCalls).toHaveLength(2);
    expect(protectedCalls.every(([, init]) => init?.method === "POST")).toBe(
      true,
    );
    expect(
      protectedCalls.every(([, init]) =>
        Object.entries(init?.headers as Record<string, string>).some(
          ([name, value]) =>
            name === "X-CSRF-Token" && value === "csrf-proof",
        ),
      ),
    ).toBe(true);
  });

  it("clears a stale token when the API reports an expired session", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: "stale-proof" }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: "expired" }), { status: 401 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: "fresh-proof" }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    await acquireCsrfToken();
    await expect(apiRequest("/v1/example", { method: "POST" })).rejects.toMatchObject({
      status: 401,
    });
    await expect(
      apiRequest("/v1/example", { method: "POST" }),
    ).resolves.toEqual({ ok: true });

    expect(fetch).toHaveBeenNthCalledWith(
      3,
      "/api/v1/auth/csrf-token",
      expect.anything(),
    );
    expect(fetch).toHaveBeenNthCalledWith(
      4,
      "/api/v1/example",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "X-CSRF-Token": "fresh-proof" }),
      }),
    );
  });

  it("keeps an intentional cancellation distinct from a network failure", async () => {
    const controller = new AbortController();
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => {
      controller.abort();
      return Promise.reject(new DOMException("Aborted", "AbortError"));
    });
    await expect(
      apiRequest("/v1/example", {}, controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("CSRF proof", () => {
  function mockApi(proofs: string[]) {
    const calls: { url: string; init?: RequestInit }[] = [];
    let next = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push({ url, init: init ?? undefined });
      if (url === "/api/v1/auth/csrf")
        return new Response(
          JSON.stringify({
            token: proofs[Math.min(next++, proofs.length - 1)],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    return calls;
  }

  function proofOf(call: { init?: RequestInit }): unknown {
    return (call.init?.headers as Record<string, string>)?.["X-CSRF-Token"];
  }

  it("acquires the session proof and sends it on unsafe requests", async () => {
    vi.resetModules();
    const calls = mockApi(["proof-1"]);
    const { apiRequest: freshRequest } = await import("../../src/api/client");

    await freshRequest("/v1/projects/p", { method: "POST", body: "{}" });

    expect(calls.map((call) => call.url)).toEqual([
      "/api/v1/auth/csrf",
      "/api/v1/projects/p",
    ]);
    expect(proofOf(calls[1])).toBe("proof-1");
  });

  it("acquires the proof once for concurrent unsafe requests", async () => {
    vi.resetModules();
    const calls = mockApi(["proof-1"]);
    const { apiRequest: freshRequest } = await import("../../src/api/client");

    await Promise.all([
      freshRequest("/v1/projects/p/a", { method: "PATCH" }),
      freshRequest("/v1/projects/p/b", { method: "DELETE" }),
    ]);

    expect(
      calls.filter((call) => call.url === "/api/v1/auth/csrf"),
    ).toHaveLength(1);
  });

  it("leaves sign-in requests free of cookie CSRF proof", async () => {
    vi.resetModules();
    const calls = mockApi(["proof-1"]);
    const { apiRequest: freshRequest } = await import("../../src/api/client");

    await freshRequest("/v1/auth/login", { method: "POST", body: "{}" });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("/api/v1/auth/login");
    expect(proofOf(calls[0])).toBeUndefined();
  });

  it("attaches an already-acquired proof to sign-out", async () => {
    vi.resetModules();
    const calls = mockApi(["proof-1"]);
    const { apiRequest: freshRequest } = await import("../../src/api/client");

    await freshRequest("/v1/projects/p", { method: "POST" });
    await freshRequest("/v1/auth/logout", { method: "POST" });

    expect(calls.map((call) => call.url)).toEqual([
      "/api/v1/auth/csrf",
      "/api/v1/projects/p",
      "/api/v1/auth/logout",
    ]);
    expect(proofOf(calls[2])).toBe("proof-1");
  });

  it("drops the cached proof when the session ends", async () => {
    vi.resetModules();
    const calls = mockApi(["proof-1", "proof-2"]);
    const { apiRequest: freshRequest, clearCsrfProof } =
      await import("../../src/api/client");

    await freshRequest("/v1/projects/p/a", { method: "POST" });
    clearCsrfProof();
    await freshRequest("/v1/projects/p/b", { method: "POST" });

    const posts = calls.filter((call) => call.url !== "/api/v1/auth/csrf");
    expect(posts.map(proofOf)).toEqual(["proof-1", "proof-2"]);
  });

  it("does not cache a proof that arrives after the session ended", async () => {
    vi.resetModules();
    let releaseProof: ((response: Response) => void) | undefined;
    let csrfCalls = 0;
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push({ url, init: init ?? undefined });
      if (url === "/api/v1/auth/csrf") {
        csrfCalls += 1;
        if (csrfCalls === 1)
          return new Promise<Response>((resolve) => {
            releaseProof = resolve;
          });
        return new Response(JSON.stringify({ token: "proof-new" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const { apiRequest: freshRequest, clearCsrfProof } =
      await import("../../src/api/client");

    const firstRequest = freshRequest("/v1/projects/p/a", { method: "POST" });
    clearCsrfProof();
    releaseProof!(
      new Response(JSON.stringify({ token: "proof-stale" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await firstRequest;

    await freshRequest("/v1/projects/p/b", { method: "POST" });

    expect(csrfCalls).toBe(2);
    expect(proofOf(calls[calls.length - 1])).toBe("proof-new");
  });

  it("sends unsafe requests even when no proof can be acquired", async () => {
    vi.resetModules();
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push({ url, init: init ?? undefined });
      if (url === "/api/v1/auth/csrf")
        return new Response(
          JSON.stringify({ detail: "authentication required" }),
          {
            status: 401,
            headers: { "Content-Type": "application/json" },
          },
        );
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const { apiRequest: freshRequest } = await import("../../src/api/client");

    await expect(
      freshRequest("/v1/projects/p", { method: "POST" }),
    ).resolves.toEqual({ ok: true });
    expect(calls.map((call) => call.url)).toEqual([
      "/api/v1/auth/csrf",
      "/api/v1/projects/p",
    ]);
    expect(proofOf(calls[1])).toBeUndefined();
  });
});
