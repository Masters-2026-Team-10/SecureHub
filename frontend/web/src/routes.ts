import { matchRoutes, type RouteObject } from "react-router";

export const projectSections = {
  Overview: "overview",
  Sources: "sources",
  Scans: "scans",
  Findings: "findings",
  Settings: "settings",
} as const;

const workspacePages = {
  Scans: "scans",
  Findings: "findings",
  Integrations: "integrations",
  Reports: "reports",
  Insights: "insights",
  "Knowledge Base": "knowledge-base",
  "AI Assistant": "ai-assistant",
  "AI Guardrails": "ai-guardrails",
  Settings: "settings",
} as const;

export type ProjectTab = keyof typeof projectSections;
export type Page =
  | "Dashboard"
  | "Projects"
  | "Project"
  | "Policies"
  | keyof typeof workspacePages;

const PROJECT_DESTINATIONS = [
  "Overview",
  "Scans",
  "Findings",
  "Settings",
] as const;

export function projectPath(
  projectId: string,
  tab: ProjectTab = "Overview",
  scanId?: string,
) {
  const path = `/projects/${encodeURIComponent(projectId)}/${projectSections[tab]}`;
  return scanId && tab === "Findings"
    ? `${path}?scan=${encodeURIComponent(scanId)}`
    : path;
}

export function pagePath(page: Page, projectId: string): string {
  if (page === "Dashboard") return "/";
  if (page === "Projects") return "/projects";
  if (page === "Policies") return "/policies";
  if (page === "Project") return projectPath(projectId);
  if (page === "Scans" || page === "Findings" || page === "Settings")
    return projectPath(projectId, page);
  return `/projects/${encodeURIComponent(projectId)}/views/${workspacePages[page]}`;
}

export function isProjectDestination(name: string): name is ProjectTab {
  return (PROJECT_DESTINATIONS as readonly string[]).includes(name);
}

export function activeDestination(page: string, tab?: string) {
  if (page === "Project")
    return tab === "Sources" ? "Scans" : tab || "Overview";
  if (page === "Dashboard") return "Overview";
  return page;
}

export function legacyPathRedirect(
  pathname: string,
  search = "",
): string | null {
  const route = resolveRoute(pathname);
  if (!route?.projectId) return null;
  const params = new URLSearchParams(
    search.startsWith("?") ? search.slice(1) : search,
  );
  const query = params.toString();
  const suffix = query ? `?${query}` : "";
  // Ambiguous /sources bookmarks default to Scans (repository actions).
  // Only explicit document intent/scope reaches Knowledge Base.
  if (route.page === "Project" && route.tab === "Sources") {
    const documents =
      params.get("intent") === "documents" ||
      params.get("scope") === "documents";
    return documents
      ? `${pagePath("Knowledge Base", route.projectId)}${suffix}`
      : `${projectPath(route.projectId, "Scans")}${suffix}`;
  }
  if (route.page === "Scans")
    return `${projectPath(route.projectId, "Scans")}${suffix}`;
  if (route.page === "Findings")
    return `${projectPath(route.projectId, "Findings")}${suffix}`;
  if (route.page === "Insights" || route.page === "Reports")
    return `${projectPath(route.projectId, "Overview")}${suffix}`;
  if (route.page === "Settings")
    return `${projectPath(route.projectId, "Settings")}${suffix}`;
  return null;
}

const routePatterns: RouteObject[] = [
  { path: "/", id: "Dashboard" },
  { path: "/projects", id: "Projects" },
  { path: "/policies", id: "Policies" },
  { path: "/projects/:projectId", id: "Project" },
  ...Object.values(projectSections).map((section) => ({
    path: `/projects/:projectId/${section}`,
    id: `project-${section}`,
  })),
  ...Object.entries(workspacePages).map(([page, section]) => ({
    path: `/projects/:projectId/views/${section}`,
    id: page,
  })),
];

export function resolveRoute(
  pathname: string,
): { page: Page; tab: ProjectTab; projectId?: string } | null {
  const match = matchRoutes(routePatterns, pathname)?.at(-1);
  if (!match) return null;
  const id = match.route.id;
  if (id === "Project")
    return {
      page: "Project",
      tab: "Overview",
      projectId: match.params.projectId,
    };
  if (id?.startsWith("project-")) {
    const tab = (Object.keys(projectSections) as ProjectTab[]).find(
      (name) => projectSections[name] === id.slice(8),
    );
    if (tab) return { page: "Project", tab, projectId: match.params.projectId };
  }
  return {
    page: id as Page,
    tab: "Overview",
    projectId: match.params.projectId,
  };
}
