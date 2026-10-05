import type { Project, ProjectRole } from "../../types/domain";
export type { Project, ProjectRole };
export interface ProjectDashboard {
  role: ProjectRole;
  projectCount?: number;
  openFindings?: number;
}
