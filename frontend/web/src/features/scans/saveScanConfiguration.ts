import { ApiError } from "../../api/client";
import type { Repository } from "../../types/domain";
import type { ScanProfile, ScanSetupDraft } from "./scan.types";
import {
  dastPayload,
  findDastProfile,
  findRepositoryByUrl,
  sastPayload,
  validateDraft,
} from "./scanSetup";

export interface ScanSetupApi {
  listRepositories: (projectId: string) => Promise<Repository[]>;
  createRepository: (
    projectId: string,
    input: { name: string; clone_url: string; default_branch: string },
  ) => Promise<Repository>;
  listProfiles: (projectId: string) => Promise<ScanProfile[]>;
  createProfile: (
    projectId: string,
    input: ReturnType<typeof sastPayload>,
  ) => Promise<ScanProfile>;
}

export type SaveScanResult =
  | { status: "saved"; profile: ScanProfile }
  | { status: "duplicate"; profile: ScanProfile }
  | {
      status: "repo-saved-profile-failed";
      error: string;
    }
  | { status: "load-failed"; error: string }
  | { status: "validation"; error: string };

function conflict(error: unknown) {
  return error instanceof ApiError && error.status === 409;
}

function messageOf(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export async function saveScanConfiguration({
  projectId,
  draft,
  targetKind,
  api,
}: {
  projectId: string;
  draft: ScanSetupDraft;
  targetKind: "repository" | "url";
  api: ScanSetupApi;
}): Promise<SaveScanResult> {
  const invalid = validateDraft(draft, targetKind);
  if (invalid) return { status: "validation", error: invalid };

  if (targetKind === "url") {
    let profiles: ScanProfile[];
    try {
      profiles = await api.listProfiles(projectId);
    } catch (error) {
      return sourceLoadFailure(error);
    }
    const existing = findDastProfile(profiles, draft.target_url || "");
    if (existing) return { status: "duplicate", profile: existing };
    try {
      const profile = await api.createProfile(projectId, dastPayload(draft));
      return { status: "saved", profile };
    } catch (error) {
      if (conflict(error)) {
        const latest = await api.listProfiles(projectId).catch(() => profiles);
        const found = findDastProfile(latest, draft.target_url || "");
        if (found) return { status: "duplicate", profile: found };
      }
      throw error;
    }
  }

  const resolved = await resolveScanRepository(projectId, draft, api);
  if (resolved.status === "load-failed") return resolved;
  try {
    const profile = await api.createProfile(
      projectId,
      sastPayload(draft, resolved.repository.id),
    );
    return { status: "saved", profile };
  } catch (error) {
    if (resolved.status === "found") throw error;
    return {
      status: "repo-saved-profile-failed",
      error: messageOf(
        error,
        "Repository added; scan configuration could not be saved",
      ),
    };
  }
}

export async function resolveScanRepository(
  projectId: string,
  draft: ScanSetupDraft,
  api: Pick<ScanSetupApi, "listRepositories" | "createRepository">,
): Promise<
  | { status: "found" | "registered"; repository: Repository }
  | { status: "load-failed"; error: string }
> {
  let repositories: Repository[];
  try {
    repositories = await api.listRepositories(projectId);
  } catch (error) {
    return sourceLoadFailure(error);
  }

  const url = draft.clone_url.trim();
  const existing = findRepositoryByUrl(repositories, url);
  if (existing) return { status: "found", repository: existing };

  try {
    const repository = await api.createRepository(projectId, {
      name: draft.name.trim(),
      clone_url: url,
      default_branch: draft.default_branch.trim(),
    });
    return { status: "registered", repository };
  } catch (error) {
    if (!conflict(error)) throw error;
    const latest = await api.listRepositories(projectId).catch(() => []);
    const repository = findRepositoryByUrl(latest, url);
    if (!repository) throw error;
    return { status: "found", repository };
  }
}

function sourceLoadFailure(error: unknown) {
  return {
    status: "load-failed" as const,
    error: messageOf(
      error,
      "Could not load existing sources. The form was not saved.",
    ),
  };
}
