import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest } from "../../src/api/client";

afterEach(() => vi.restoreAllMocks());

describe("apiRequest", () => {
  it("uses the HttpOnly cookie credential mode", async () => {
    const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    await expect(apiRequest<{ ok: boolean }>("/v1/example")).resolves.toEqual({ ok: true });
    expect(request).toHaveBeenCalledWith("/api/v1/example", expect.objectContaining({ credentials: "include" }));
  });

  it("translates a safe API error response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Not permitted" }), { status: 403, headers: { "Content-Type": "application/json" } }),
    );
    await expect(apiRequest("/v1/example")).rejects.toEqual(new ApiError("Not permitted", 403));
  });
});
