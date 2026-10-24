import { ApiError, apiRequest } from "../../api/client";
import { findingsApi } from "../../api/endpoints/findings";
import { notificationsApi } from "../../api/endpoints/notifications";
import { scansApi } from "../../api/endpoints/scans";
import type { Page, ProjectTab } from "../../routes";
import type {
  AiStatus,
  Finding,
  GlobalDocuments,
  InsightMetrics,
  ProjectMembers,
  ProjectNotifications,
  Repository,
  Scan,
  SecurityDocument,
  ServiceHealth,
  TelegramStatus,
} from "../../types/domain";
import type { Integration } from "../settings/IntegrationsPage";
import type { ScanProfile, ScanTypeDefinition } from "../scans/scan.types";

/** Everything the signed-in console can show for one project. */
export type ProjectData = {
  scans: Scan[];
  findings: Finding[];
  repos: Repository[];
  documents: SecurityDocument[];
  globalDocuments: GlobalDocuments;
  members: ProjectMembers;
  integrations: Integration[];
  notifications: ProjectNotifications;
  telegram: TelegramStatus;
  scanProfiles: ScanProfile[];
  insights: InsightMetrics;
  scanTypes: ScanTypeDefinition[];
  ai: AiStatus;
  serviceHealth: ServiceHealth;
};

export type ResourceKey = keyof ProjectData;

export const EMPTY_PROJECT_DATA: ProjectData = {
  scans: [],
  findings: [],
  repos: [],
  documents: [],
  globalDocuments: { canManage: false, documents: [] },
  members: { members: [], invitations: [] },
  integrations: [],
  notifications: { preferences: {}, notifications: [] },
  telegram: { configured: false, connected: false },
  scanProfiles: [],
  insights: {},
  scanTypes: [],
  ai: { available: false, reason: "" },
  serviceHealth: { visible: false, checkedAt: null, services: [] },
};

/** The top bar shows notifications on every page that has a project context. */
export const SHELL_RESOURCES: readonly ResourceKey[] = ["notifications"];

const NO_RESOURCES: readonly ResourceKey[] = [];
const OVERVIEW_LIVE: readonly ResourceKey[] = ["findings"];
const FINDINGS_LIVE: readonly ResourceKey[] = ["findings"];

const PROJECT_TAB_RESOURCES: Record<ProjectTab, readonly ResourceKey[]> = {
  Overview: ["repos", "scans", "findings", "members", "insights"],
  Sources: [],
  Scans: ["repos", "scanProfiles", "scanTypes", "scans"],
  Findings: ["findings", "scans", "members", "ai"],
  Settings: ["telegram"],
};

const PAGE_RESOURCES: Partial<Record<Page, readonly ResourceKey[]>> = {
  Integrations: ["integrations", "serviceHealth"],
  "Knowledge Base": ["documents", "globalDocuments"],
};

/** Data a page must have before it renders (on top of SHELL_RESOURCES). */
export function resourcesFor(
  page: Page | "Not Found",
  tab: ProjectTab,
): readonly ResourceKey[] {
  if (page === "Project" || page === "Dashboard")
    return PROJECT_TAB_RESOURCES[tab];
  if (page === "Scans" || page === "Findings" || page === "Settings")
    return PROJECT_TAB_RESOURCES[page];
  return page === "Not Found"
    ? NO_RESOURCES
    : PAGE_RESOURCES[page] || NO_RESOURCES;
}

/** Data the visible page shows as live state and therefore polls. */
export function liveResourcesFor(
  page: Page | "Not Found",
  tab: ProjectTab,
): readonly ResourceKey[] {
  if (page !== "Project" && page !== "Dashboard") return NO_RESOURCES;
  if (tab === "Overview") return OVERVIEW_LIVE;
  if (tab === "Findings") return FINDINGS_LIVE;
  return NO_RESOURCES;
}

/** Pages people usually open next; prefetched when the network is idle. */
export const LIKELY_NEXT_RESOURCES: readonly ResourceKey[] = [
  ...new Set([
    ...PROJECT_TAB_RESOURCES.Overview,
    ...PROJECT_TAB_RESOURCES.Scans,
    ...PROJECT_TAB_RESOURCES.Findings,
  ]),
];

function normaliseMembers(value: unknown): ProjectMembers {
  const members = value as ProjectMembers | null;
  return Array.isArray(value) || !members?.members
    ? EMPTY_PROJECT_DATA.members
    : members;
}

export async function fetchResource<K extends ResourceKey>(
  key: K,
  projectId: string,
  signal?: AbortSignal,
): Promise<ProjectData[K]> {
  const project = `/v1/projects/${projectId}`;
  const get = <T>(path: string) => apiRequest<T>(path, { signal });
  const loaders: { [R in ResourceKey]: () => Promise<ProjectData[R]> } = {
    scans: () => scansApi.list(projectId, signal),
    findings: () => findingsApi.list(projectId, signal),
    repos: () => get(`${project}/repositories`),
    documents: () => get(`${project}/security-documents`),
    globalDocuments: () => get("/v1/security-documents"),
    members: () => get(`${project}/members`).then(normaliseMembers),
    integrations: () => get(`${project}/integrations`),
    notifications: () => notificationsApi.list(projectId, signal),
    telegram: () => get(`${project}/telegram`),
    scanProfiles: () => get(`${project}/scan-profiles`),
    insights: () => get(`${project}/insights`),
    scanTypes: () => get(`${project}/scan-types`),
    // A failed status check means AI cannot be used; it must not break the page.
    ai: () =>
      get<AiStatus>(`${project}/ai-status`).catch((error: unknown) => {
        if (signal?.aborted) throw error;
        return { available: false, reason: "AI status could not be checked." };
      }),
    // Only Owners may read platform health; a 403 hides the panel instead of failing the page.
    serviceHealth: () =>
      get<Omit<ServiceHealth, "visible">>(`${project}/service-health`).then(
        (health) => ({ ...health, visible: true }),
        (error: unknown) => {
          if (signal?.aborted) throw error;
          if (error instanceof ApiError && error.status === 403)
            return EMPTY_PROJECT_DATA.serviceHealth;
          return {
            visible: true,
            checkedAt: null,
            services: [],
            error: "Could not check service health.",
          };
        },
      ),
  };
  return loaders[key]();
}

/** Prefetching is skipped when the user asked to save data or the link is very slow. */
export function canPrefetch(): boolean {
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (!connection) return true;
  return (
    !connection.saveData &&
    !["slow-2g", "2g"].includes(connection.effectiveType || "")
  );
}

/** Poll interval: fast while a scan runs, then back off while nothing changes. */
export const ACTIVE_SCAN_POLL_MS = 1500;
export const IDLE_POLL_STEPS_MS = [5000, 10000, 30000] as const;
export const NOTIFICATIONS_POLL_MS = 30000;

export function pollInterval(activeScan: boolean, quietPolls: number): number {
  if (activeScan) return ACTIVE_SCAN_POLL_MS;
  return IDLE_POLL_STEPS_MS[
    Math.min(quietPolls, IDLE_POLL_STEPS_MS.length - 1)
  ];
}
