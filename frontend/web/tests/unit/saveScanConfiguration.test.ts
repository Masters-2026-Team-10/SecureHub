import { afterEach, expect, it, vi } from "vitest";
import { ApiError } from "../../src/api/client";
import { saveScanConfiguration } from "../../src/features/scans/saveScanConfiguration";
import { emptyDraft } from "../../src/features/scans/scanSetup";
import type { Repository } from "../../src/types/domain";
import type { ScanProfile } from "../../src/features/scans/scan.types";

afterEach(() => vi.restoreAllMocks());

const repo: Repository = {
  id: "repo-1",
  name: "Example",
  cloneUrl: "https://github.com/org/example.git",
  defaultBranch: "main",
};
const profile: ScanProfile = {
  id: "prof-1",
  scanType: "SAST",
  name: "Example",
  repositoryId: "repo-1",
  frequency: "MANUAL",
  enabled: true,
  scheduleHour: 2,
  scheduleDay: 1,
  authorizationConfirmed: false,
};

function draft(overrides = {}) {
  return {
    ...emptyDraft("SAST"),
    name: "Example",
    clone_url: "https://github.com/org/example.git",
    default_branch: "main",
    ...overrides,
  };
}

function api(
  overrides: Partial<Parameters<typeof saveScanConfiguration>[0]["api"]> = {},
) {
  return {
    listRepositories: vi.fn().mockResolvedValue([]),
    createRepository: vi.fn().mockResolvedValue(repo),
    listProfiles: vi.fn().mockResolvedValue([]),
    createProfile: vi.fn().mockResolvedValue(profile),
    ...overrides,
  };
}

it("registers a new repository then saves its profile", async () => {
  const client = api();
  const result = await saveScanConfiguration({
    projectId: "p1",
    draft: draft(),
    targetKind: "repository",
    api: client,
  });
  expect(result.status).toBe("saved");
  expect(client.createRepository).toHaveBeenCalledWith("p1", {
    name: "Example",
    clone_url: "https://github.com/org/example.git",
    default_branch: "main",
  });
  expect(client.createProfile).toHaveBeenCalledWith(
    "p1",
    expect.objectContaining({
      scan_type: "SAST",
      repository_id: "repo-1",
      authorization_confirmed: false,
    }),
  );
  expect(client.createProfile).toHaveBeenCalledWith(
    "p1",
    expect.not.objectContaining({ target_url: expect.anything() }),
  );
});

it("reuses an existing repository instead of creating another", async () => {
  const client = api({
    listRepositories: vi.fn().mockResolvedValue([repo]),
  });
  await saveScanConfiguration({
    projectId: "p1",
    draft: draft(),
    targetKind: "repository",
    api: client,
  });
  expect(client.createRepository).not.toHaveBeenCalled();
  expect(client.createProfile).toHaveBeenCalledWith(
    "p1",
    expect.objectContaining({ repository_id: "repo-1" }),
  );
});

it("creates another configuration for the same repository on either branch", async () => {
  const client = api({
    listRepositories: vi.fn().mockResolvedValue([repo]),
    listProfiles: vi.fn().mockResolvedValue([profile]),
  });
  for (const branch of ["main", "release"]) {
    const result = await saveScanConfiguration({
      projectId: "p1",
      draft: draft({ name: `Scan ${branch}`, default_branch: branch }),
      targetKind: "repository",
      api: client,
    });
    expect(result.status).toBe("saved");
    expect(client.createProfile).toHaveBeenLastCalledWith(
      "p1",
      expect.objectContaining({ repository_id: repo.id, branch }),
    );
  }
  expect(client.createRepository).not.toHaveBeenCalled();
});

it("reuses the repository after a concurrent registration", async () => {
  const client = api({
    listRepositories: vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([repo]),
    createRepository: vi
      .fn()
      .mockRejectedValue(new ApiError("already exists", 409)),
  });
  const result = await saveScanConfiguration({
    projectId: "p1",
    draft: draft({ default_branch: "release" }),
    targetKind: "repository",
    api: client,
  });
  expect(result.status).toBe("saved");
  expect(client.createProfile).toHaveBeenCalledExactlyOnceWith(
    "p1",
    expect.objectContaining({ repository_id: repo.id, branch: "release" }),
  );
});

it("keeps a registered repository when profile creation fails", async () => {
  const client = api({
    createProfile: vi.fn().mockRejectedValue(new Error("profile down")),
  });
  const result = await saveScanConfiguration({
    projectId: "p1",
    draft: draft(),
    targetKind: "repository",
    api: client,
  });
  expect(result).toMatchObject({
    status: "repo-saved-profile-failed",
    error: "profile down",
  });
});

it("treats a DAST 409 as the existing website configuration", async () => {
  const website = {
    ...profile,
    scanType: "DAST",
    targetUrl: "https://example.com",
  };
  const client = api({
    createProfile: vi
      .fn()
      .mockRejectedValue(new ApiError("already exists", 409)),
    listProfiles: vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([website]),
  });
  const result = await saveScanConfiguration({
    projectId: "p1",
    draft: {
      ...emptyDraft("DAST"),
      name: "Portal",
      target_url: website.targetUrl,
      authorization_confirmed: true,
    },
    targetKind: "url",
    api: client,
  });
  expect(result).toEqual({ status: "duplicate", profile: website });
});

it("sends DAST fields without a repository id", async () => {
  const dast: ScanProfile = {
    ...profile,
    id: "dast-1",
    scanType: "DAST",
    targetUrl: "https://example.com",
    repositoryId: undefined,
    authorizationConfirmed: true,
  };
  const client = api({
    createProfile: vi.fn().mockResolvedValue(dast),
  });
  const result = await saveScanConfiguration({
    projectId: "p1",
    draft: {
      ...emptyDraft("DAST"),
      name: "Portal",
      target_url: "https://example.com/",
      authorization_confirmed: true,
    },
    targetKind: "url",
    api: client,
  });
  expect(result.status).toBe("saved");
  expect(client.createRepository).not.toHaveBeenCalled();
  expect(client.createProfile).toHaveBeenCalledWith(
    "p1",
    expect.objectContaining({
      scan_type: "DAST",
      target_url: "https://example.com",
      authorization_confirmed: true,
    }),
  );
  expect(client.createProfile).toHaveBeenCalledWith(
    "p1",
    expect.not.objectContaining({ repository_id: expect.anything() }),
  );
});

it("does not assume a failed source list means the source is new", async () => {
  const client = api({
    listRepositories: vi.fn().mockRejectedValue(new Error("offline")),
  });
  const result = await saveScanConfiguration({
    projectId: "p1",
    draft: draft(),
    targetKind: "repository",
    api: client,
  });
  expect(result.status).toBe("load-failed");
  expect(client.createRepository).not.toHaveBeenCalled();
});
