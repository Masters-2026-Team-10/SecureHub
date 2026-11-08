import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest } from "../../src/api/client";

afterEach(() => vi.restoreAllMocks());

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
