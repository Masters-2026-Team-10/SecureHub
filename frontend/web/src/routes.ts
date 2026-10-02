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
  return `/projects/${encodeURIComponent(projectId)}/views/${workspacePages[page]}`;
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
