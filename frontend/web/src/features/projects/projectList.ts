import { projectRoleLabel } from "../../lib/format";
import type { Project } from "../../types/domain";

export const PROJECTS_PAGE_SIZE = 10;
export const PROJECT_NAME_MIN = 2;
export const PROJECT_NAME_MAX = 120;

export type ProjectSort = "name" | "role";

export function filterProjects(projects: Project[], query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return projects;
  return projects.filter((project) =>
    `${project.name} ${projectRoleLabel(project.role)}`
      .toLowerCase()
      .includes(needle),
  );
}

export function sortProjects(projects: Project[], sort: ProjectSort) {
  return [...projects].sort((left, right) => {
    const primary =
      sort === "role"
        ? projectRoleLabel(left.role).localeCompare(
            projectRoleLabel(right.role),
          ) || left.name.localeCompare(right.name)
        : left.name.localeCompare(right.name);
    if (primary !== 0) return primary;
    return left.id.localeCompare(right.id);
  });
}

export function paginateProjects(
  projects: Project[],
  page: number,
  pageSize = PROJECTS_PAGE_SIZE,
) {
  const pageCount = Math.max(1, Math.ceil(projects.length / pageSize));
  const current = Math.min(Math.max(1, page), pageCount);
  const start = (current - 1) * pageSize;
  return {
    page: current,
    pageCount,
    rows: projects.slice(start, start + pageSize),
    start: projects.length ? start + 1 : 0,
    end: Math.min(start + pageSize, projects.length),
  };
}
