import type { Repository } from "../../types/domain";
import type {
  ScanProfile,
  ScanProfileInput,
  ScanSetupDraft,
} from "./scan.types";

export const PROFILE_NAME_MIN = 2;
export const PROFILE_NAME_MAX = 120;
export const REPO_URL_MIN = 10;
export const REPO_URL_MAX = 500;
export const BRANCH_MIN = 1;
export const BRANCH_MAX = 100;
export const WEEKDAYS = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
  { value: 7, label: "Sunday" },
] as const;

export function emptyDraft(scanType: string): ScanSetupDraft {
  return {
    scan_type: scanType,
    name: "",
    repository_id: "",
    target_url: "",
    clone_url: "",
    default_branch: "main",
    frequency: "MANUAL",
    schedule_hour: 2,
    schedule_day: 1,
    enabled: true,
    authorization_confirmed: false,
  };
}

export function isGithubGitUrl(value: string) {
  try {
    const parsed = new URL(value.trim());
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === "github.com" ||
        parsed.hostname === "www.github.com") &&
      parsed.pathname.endsWith(".git") &&
      value.trim().length >= REPO_URL_MIN &&
      value.trim().length <= REPO_URL_MAX
    );
  } catch {
    return false;
  }
}

export function isValidBranch(value: string) {
  return (
    value.length >= BRANCH_MIN &&
    value.length <= BRANCH_MAX &&
    /^[A-Za-z0-9._/-]+$/.test(value)
  );
}

export function normalizeDastUrl(value: string) {
  return value.trim().replace(/\/+$/, "");
}

export function findRepositoryByUrl(repositories: Repository[], url: string) {
  const wanted = url.trim();
  return repositories.find((repository) => repository.cloneUrl === wanted);
}

export function findSastProfile(profiles: ScanProfile[], repositoryId: string) {
  return profiles.find(
    (profile) =>
      profile.scanType === "SAST" &&
      String(profile.repositoryId || "") === String(repositoryId),
  );
}

export function findDastProfile(profiles: ScanProfile[], url: string) {
  const wanted = normalizeDastUrl(url).toLowerCase();
  return profiles.find(
    (profile) =>
      profile.scanType === "DAST" &&
      normalizeDastUrl(profile.targetUrl || "").toLowerCase() === wanted,
  );
}

export function sastPayload(
  draft: ScanSetupDraft,
  repositoryId: string,
): ScanProfileInput {
  return {
    scan_type: "SAST",
    name: draft.name.trim(),
    repository_id: repositoryId,
    frequency: draft.frequency,
    schedule_hour: draft.schedule_hour,
    schedule_day: draft.schedule_day,
    enabled: draft.enabled,
    authorization_confirmed: false,
  };
}

export function dastPayload(draft: ScanSetupDraft): ScanProfileInput {
  return {
    scan_type: "DAST",
    name: draft.name.trim(),
    target_url: normalizeDastUrl(draft.target_url || ""),
    frequency: draft.frequency,
    schedule_hour: draft.schedule_hour,
    schedule_day: draft.schedule_day,
    enabled: draft.enabled,
    authorization_confirmed: draft.authorization_confirmed,
  };
}

export function profileToDraft(
  profile: ScanProfile,
  repository?: Repository,
): ScanSetupDraft {
  return {
    ...profileToInput(profile),
    clone_url: repository?.cloneUrl || "",
    default_branch: repository?.defaultBranch || "main",
    repository_id: profile.repositoryId || "",
    target_url: profile.targetUrl || "",
  };
}

export function profileToInput(profile: ScanProfile): ScanProfileInput {
  return {
    scan_type: profile.scanType,
    name: profile.name,
    repository_id: profile.repositoryId || null,
    target_url: profile.targetUrl || null,
    frequency: profile.frequency as ScanProfileInput["frequency"],
    schedule_hour: profile.scheduleHour,
    schedule_day: profile.scheduleDay,
    enabled: profile.enabled,
    authorization_confirmed: profile.authorizationConfirmed,
  };
}

export type DraftFieldErrors = Partial<
  Record<
    "name" | "clone_url" | "default_branch" | "target_url" | "authorization",
    string
  >
>;

export function draftFieldErrors(
  draft: ScanSetupDraft,
  targetKind: string,
): DraftFieldErrors {
  const errors: DraftFieldErrors = {};
  const name = draft.name.trim();
  if (name.length < PROFILE_NAME_MIN || name.length > PROFILE_NAME_MAX) {
    errors.name = `Name must be between ${PROFILE_NAME_MIN} and ${PROFILE_NAME_MAX} characters.`;
  }
  if (targetKind === "repository") {
    if (!isGithubGitUrl(draft.clone_url)) {
      errors.clone_url = "Enter an HTTPS github.com URL that ends in .git.";
    }
    if (!isValidBranch(draft.default_branch.trim())) {
      errors.default_branch =
        "Branch names may use letters, numbers, dots, underscores, slashes, and hyphens.";
    }
    return errors;
  }
  if (!normalizeDastUrl(draft.target_url || "")) {
    errors.target_url = "Enter the website URL to scan.";
  }
  if (!draft.authorization_confirmed) {
    errors.authorization =
      "Confirm that you own or are authorized to test this website.";
  }
  return errors;
}

export function validateDraft(draft: ScanSetupDraft, targetKind: string) {
  const errors = draftFieldErrors(draft, targetKind);
  return Object.values(errors)[0] || "";
}

export function frequencyLabel(frequency: string) {
  if (frequency === "MANUAL") return "Manual";
  if (frequency === "DAILY") return "Daily";
  if (frequency === "WEEKLY") return "Weekly";
  if (frequency === "MONTHLY") return "Monthly";
  return frequency;
}

function utcHour(hour: number) {
  return `${String(hour).padStart(2, "0")}:00 UTC`;
}

export function scheduleState(profile: ScanProfile) {
  if (profile.frequency === "MANUAL") return "On demand";
  if (!profile.enabled) return "Paused";
  const time = utcHour(profile.scheduleHour);
  if (profile.frequency === "WEEKLY") {
    const weekday =
      WEEKDAYS.find((item) => item.value === profile.scheduleDay)?.label ||
      `Day ${profile.scheduleDay}`;
    return `${weekday} · ${time}`;
  }
  if (profile.frequency === "MONTHLY") {
    return `Day ${profile.scheduleDay} · ${time}`;
  }
  return `Daily · ${time}`;
}

export function scheduleSummary(profile: ScanProfile) {
  const state = scheduleState(profile);
  if (profile.frequency === "MANUAL" || !profile.enabled) return state;
  if (profile.nextRunAt) {
    return `${state} · Next ${new Date(profile.nextRunAt).toLocaleString()}`;
  }
  return state;
}

export function typeLabel(scanType: string) {
  if (scanType === "SAST") return "SAST — Code scanning";
  if (scanType === "DAST") return "DAST — Website scanning";
  return scanType;
}
