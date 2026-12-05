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
