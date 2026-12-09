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
  Reports: "reports",
  Insights: "insights",
  Settings: "settings",
} as const;

export type ProjectTab = keyof typeof projectSections;
export type Page =
  "Dashboard" | "Projects" | "Project" | keyof typeof workspacePages;
export type RouteView = Page | "Login" | "Not Found";
export type RouteChunk = "workspace" | "projects" | "settings";
export type RouteId =
  | "Dashboard"
  | "Login"
  | "Projects"
  | "Project"
  | "ProjectOverview"
  | "ProjectSources"
  | "ProjectScans"
  | "ProjectFindings"
  | "ProjectSettings"
  | "WorkspaceScans"
  | "WorkspaceFindings"
  | "WorkspaceReports"
  | "WorkspaceInsights"
  | "WorkspaceSettings"
  | "NotFound";

export interface RouteDefinition {
  id: RouteId;
  path: string;
  view: RouteView;
  tab: ProjectTab;
  destination?: string;
  chunk?: RouteChunk;
  redirect?: (params: { projectId?: string }, search: string) => string | null;
}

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

function querySuffix(search: string) {
  const params = new URLSearchParams(
    search.startsWith("?") ? search.slice(1) : search,
  );
  const query = params.toString();
  return query ? `?${query}` : "";
}

function redirectToProjectTab(
  projectId: string | undefined,
  tab: ProjectTab,
  search: string,
) {
  if (!projectId) return null;
  return `${projectPath(projectId, tab)}${querySuffix(search)}`;
}

/**
 * The single route table: `resolveRoute` uses its paths for matching, and the
 * app renders the same definitions through React Router's `useRoutes`.
 */
export const ROUTES: readonly RouteDefinition[] = [
  {
    id: "Dashboard",
    path: "/",
    view: "Dashboard",
    tab: "Overview",
    destination: "Overview",
    chunk: "workspace",
  },
  { id: "Login", path: "/login", view: "Login", tab: "Overview" },
  {
    id: "Projects",
    path: "/projects",
    view: "Projects",
    tab: "Overview",
    destination: "Projects",
    chunk: "projects",
  },
  {
    id: "Project",
    path: "/projects/:projectId",
    view: "Project",
    tab: "Overview",
    destination: "Overview",
    chunk: "workspace",
  },
  ...Object.entries(projectSections).map(([name, section]): RouteDefinition => {
    const tab = name as ProjectTab;
    // /sources bookmarks go to Scans, which now holds repository actions.
    const redirect =
      tab === "Sources"
        ? (params: { projectId?: string }, search: string) =>
            redirectToProjectTab(params.projectId, "Scans", search)
        : undefined;
    return {
      id: `Project${name}` as RouteId,
      path: `/projects/:projectId/${section}`,
      view: "Project",
      tab,
      destination: tab === "Sources" ? "Scans" : tab,
      chunk: tab === "Settings" ? "settings" : "workspace",
      redirect,
    };
  }),
  ...Object.entries(workspacePages).map(([name, section]): RouteDefinition => ({
    id: `Workspace${name}` as RouteId,
    path: `/projects/:projectId/views/${section}`,
    view: name as keyof typeof workspacePages,
    tab: "Overview",
    redirect: (params, search) =>
      redirectToProjectTab(
        params.projectId,
        name === "Reports" || name === "Insights"
          ? "Overview"
          : (name as ProjectTab),
        search,
      ),
  })),
  { id: "NotFound", path: "*", view: "Not Found", tab: "Overview" },
];

const matchableRoutes: RouteObject[] = ROUTES.map(({ id, path }) => ({
  id,
  path,
}));

const definitionsById = new Map(ROUTES.map((route) => [route.id, route]));

export interface ResolvedRoute {
  id: RouteId;
  view: RouteView;
  tab: ProjectTab;
  chunk?: RouteChunk;
  projectId?: string;
  redirectTo?: string;
}

export function resolveRoute(
  pathname: string,
  search = "",
): ResolvedRoute | null {
  const match = matchRoutes(matchableRoutes, pathname)?.at(-1);
  const definition = match && definitionsById.get(match.route.id as RouteId);
  if (!definition || !match) return null;
  const params = { projectId: match.params.projectId };
  return {
    id: definition.id,
    view: definition.view,
    tab: definition.tab,
    chunk: definition.chunk,
    projectId: params.projectId,
    redirectTo: definition.redirect?.(params, search) ?? undefined,
  };
}

export function legacyPathRedirect(
  pathname: string,
  search = "",
): string | null {
  return resolveRoute(pathname, search)?.redirectTo ?? null;
}
