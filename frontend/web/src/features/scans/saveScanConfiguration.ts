import { ApiError } from "../../api/client";
import type { Repository } from "../../types/domain";
import type { ScanProfile, ScanSetupDraft } from "./scan.types";
import {
  dastPayload,
  findDastProfile,
  findRepositoryByUrl,
  findSastProfile,
  sastPayload,
  validateDraft,
} from "./scanSetup";

export interface ScanSetupApi {
  listRepositories: (projectId: string) => Promise<Repository[]>;
  createRepository: (
    projectId: string,
    input: { name: string; clone_url: string; default_branch: string },
  ) => Promise<Repository>;
  updateRepositoryBranch: (
    projectId: string,
    repositoryId: string,
    defaultBranch: string,
  ) => Promise<Repository>;
  listProfiles: (projectId: string) => Promise<ScanProfile[]>;
  createProfile: (
    projectId: string,
    input: ReturnType<typeof sastPayload>,
  ) => Promise<ScanProfile>;
}

export type BranchChange = { from: string; to: string };

export type SaveScanResult =
  | {
      status: "saved";
      profile: ScanProfile;
      repository?: Repository;
      branchChange?: BranchChange;
    }
  | {
      status: "duplicate";
      profile: ScanProfile;
      repository?: Repository;
      branchChange?: BranchChange;
    }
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

  let repositories: Repository[];
  let profiles: ScanProfile[];
  try {
    [repositories, profiles] = await Promise.all([
      api.listRepositories(projectId),
      api.listProfiles(projectId),
    ]);
  } catch (error) {
    return {
      status: "load-failed",
      error: messageOf(
        error,
        "Could not load existing sources. The form was not saved.",
      ),
    };
  }

  if (targetKind === "url") {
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

  const url = draft.clone_url.trim();
  const branch = draft.default_branch.trim() || "main";
  let branchChange: BranchChange | undefined;
  const retained = repositories.find(
    (item) => String(item.id) === String(retainedRepositoryId || ""),
  );
  let repository =
    retained && retained.cloneUrl === url
      ? retained
      : findRepositoryByUrl(repositories, url);

  if (repository) {
    if (repository.defaultBranch !== branch) {
      branchChange = { from: repository.defaultBranch, to: branch };
      repository = await api.updateRepositoryBranch(
        projectId,
        repository.id,
        branch,
      );
    }
    const existing = findSastProfile(profiles, repository.id);
    if (existing)
      return {
        status: "duplicate",
        profile: existing,
        repository,
        branchChange,
      };
    try {
      const profile = await api.createProfile(
        projectId,
        sastPayload(draft, repository.id),
      );
      return { status: "saved", profile, repository, branchChange };
    } catch (error) {
      if (conflict(error)) {
        const latest = await api.listProfiles(projectId).catch(() => profiles);
        const found = findSastProfile(latest, repository.id);
        if (found)
          return {
            status: "duplicate",
            profile: found,
            repository,
            branchChange,
          };
      }
      throw error;
    }
  }

  let created: Repository;
  try {
    created = await api.createRepository(projectId, {
      name: draft.name.trim(),
      clone_url: url,
      default_branch: branch,
    });
  } catch (error) {
    if (conflict(error)) {
      const latest = await api
        .listRepositories(projectId)
        .catch(() => repositories);
      let found = findRepositoryByUrl(latest, url);
      if (!found) throw error;
      if (found.defaultBranch !== branch) {
        branchChange = { from: found.defaultBranch, to: branch };
        found = await api.updateRepositoryBranch(projectId, found.id, branch);
      }
      const existing = findSastProfile(profiles, found.id);
      if (existing)
        return {
          status: "duplicate",
          profile: existing,
          repository: found,
          branchChange,
        };
      created = found;
    } else {
      throw error;
    }
  }

  try {
    const profile = await api.createProfile(
      projectId,
      sastPayload(draft, created.id),
    );
    return {
      status: "saved",
      profile,
      repository: created,
      branchChange,
    };
  } catch (error) {
    if (conflict(error)) {
      const latest = await api.listProfiles(projectId).catch(() => profiles);
      const found = findSastProfile(latest, created.id);
      if (found)
        return { status: "duplicate", profile: found, repository: created };
    }
    return {
      status: "repo-saved-profile-failed",
      repository: created,
      error: messageOf(
        error,
        "Repository added; scan configuration could not be saved",
      ),
    };
  }
}
