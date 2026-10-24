import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LIKELY_NEXT_RESOURCES,
  canPrefetch,
  fetchResource,
  liveResourcesFor,
  pollInterval,
  resourcesFor,
} from "../../src/features/projects/projectData";
import { ApiError, apiRequest } from "../../src/api/client";

vi.mock("../../src/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/api/client")>()),
  apiRequest: vi.fn(),
}));

describe("resourcesFor", () => {
  it("loads only what each page shows", () => {
    expect(resourcesFor("Project", "Findings")).toEqual([
      "findings",
      "scans",
      "members",
      "ai",
    ]);
    expect(resourcesFor("Project", "Settings")).toEqual(["telegram"]);
    expect(resourcesFor("Integrations", "Overview")).toEqual([
      "integrations",
      "serviceHealth",
    ]);
    expect(resourcesFor("Knowledge Base", "Overview")).toEqual([
      "documents",
      "globalDocuments",
    ]);
  });

  it("needs no project data on workspace-wide pages", () => {
    expect(resourcesFor("Projects", "Overview")).toEqual([]);
    expect(resourcesFor("Not Found", "Overview")).toEqual([]);
  });

  it("returns stable references so effects do not refire on re-render", () => {
    expect(resourcesFor("Project", "Scans")).toBe(
      resourcesFor("Project", "Scans"),
    );
    expect(resourcesFor("Projects", "Overview")).toBe(
      resourcesFor("Not Found", "Overview"),
    );
  });

  it("never asks for the same resource twice when prefetching", () => {
    expect(new Set(LIKELY_NEXT_RESOURCES).size).toBe(
      LIKELY_NEXT_RESOURCES.length,
    );
  });
});

describe("liveResourcesFor", () => {
  it("polls only the data the visible page treats as live", () => {
    expect(liveResourcesFor("Project", "Overview")).toEqual(["findings"]);
    expect(liveResourcesFor("Project", "Findings")).toEqual(["findings"]);
    expect(liveResourcesFor("Project", "Scans")).toEqual([]);
    expect(liveResourcesFor("Knowledge Base", "Overview")).toEqual([]);
  });
});

describe("pollInterval", () => {
  it("polls quickly while a scan is active", () => {
    expect(pollInterval(true, 5)).toBe(1500);
  });

  it("backs off while nothing changes", () => {
    expect(pollInterval(false, 0)).toBe(5000);
    expect(pollInterval(false, 1)).toBe(10000);
    expect(pollInterval(false, 2)).toBe(30000);
    expect(pollInterval(false, 99)).toBe(30000);
  });
});

describe("canPrefetch", () => {
  const original = Object.getOwnPropertyDescriptor(navigator, "connection");
  afterEach(() => {
    if (original) Object.defineProperty(navigator, "connection", original);
    else delete (navigator as { connection?: unknown }).connection;
  });
  const connection = (value: unknown) =>
    Object.defineProperty(navigator, "connection", {
      value,
      configurable: true,
    });

  it("prefetches when the browser gives no connection hints", () => {
    connection(undefined);
    expect(canPrefetch()).toBe(true);
  });

  it("skips prefetching on Save-Data or 2G", () => {
    connection({ saveData: true, effectiveType: "4g" });
    expect(canPrefetch()).toBe(false);
    connection({ saveData: false, effectiveType: "2g" });
    expect(canPrefetch()).toBe(false);
    connection({ saveData: false, effectiveType: "4g" });
    expect(canPrefetch()).toBe(true);
  });
});

describe("fetchResource", () => {
  it("normalises an unexpected members payload to an empty list", async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce([]);
    await expect(fetchResource("members", "p1")).resolves.toEqual({
      members: [],
      invitations: [],
    });
    expect(apiRequest).toHaveBeenCalledWith("/v1/projects/p1/members", {
      signal: undefined,
    });
  });

  it("marks service health visible when the Owner can read it", async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({
      checkedAt: "2026-10-24T05:00:00Z",
      services: [],
    });
    await expect(fetchResource("serviceHealth", "p1")).resolves.toEqual({
      visible: true,
      checkedAt: "2026-10-24T05:00:00Z",
      services: [],
    });
  });

  it("hides service health from non-Owners instead of failing the page", async () => {
    vi.mocked(apiRequest).mockRejectedValueOnce(
      new ApiError("Owner role required", 403),
    );
    await expect(fetchResource("serviceHealth", "p1")).resolves.toEqual({
      visible: false,
      checkedAt: null,
      services: [],
    });
  });

  it("shows an error state when service health cannot be checked", async () => {
    vi.mocked(apiRequest).mockRejectedValueOnce(
      new ApiError("Bad gateway", 502),
    );
    await expect(fetchResource("serviceHealth", "p1")).resolves.toMatchObject({
      visible: true,
      error: "Could not check service health.",
    });
  });
});
