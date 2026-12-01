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
      repository: Repository;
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
  retainedRepositoryId,
  api,
}: {
  projectId: string;
  draft: ScanSetupDraft;
  targetKind: "repository" | "url";
  retainedRepositoryId?: string | null;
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

  let repositories: Repository[];
  try {
    repositories = await api.listRepositories(projectId);
  } catch (error) {
    return sourceLoadFailure(error);
  }

  const url = draft.clone_url.trim();
  const retained = repositories.find(
    (item) => item.id === retainedRepositoryId && item.cloneUrl === url,
  );
  let repository = retained ?? findRepositoryByUrl(repositories, url);
  if (repository) {
    const profile = await api.createProfile(
      projectId,
      sastPayload(draft, repository.id),
    );
    return { status: "saved", profile };
  }

  try {
    repository = await api.createRepository(projectId, {
      name: draft.name.trim(),
      clone_url: url,
      default_branch: draft.default_branch.trim(),
    });
  } catch (error) {
    if (!conflict(error)) throw error;
    const latest = await api
      .listRepositories(projectId)
      .catch(() => repositories);
    repository = findRepositoryByUrl(latest, url);
    if (!repository) throw error;
  }

  try {
    const profile = await api.createProfile(
      projectId,
      sastPayload(draft, repository.id),
    );
    return { status: "saved", profile };
  } catch (error) {
    return {
      status: "repo-saved-profile-failed",
      repository,
      error: messageOf(
        error,
        "Repository added; scan configuration could not be saved",
      ),
    };
  }
}

function sourceLoadFailure(error: unknown): SaveScanResult {
  return {
    status: "load-failed",
    error: messageOf(
      error,
      "Could not load existing sources. The form was not saved.",
    ),
  };
}
