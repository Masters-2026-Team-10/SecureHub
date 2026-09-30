import { apiRequest } from "../client";
import type { Project } from "../../types/domain";

export const projectsApi = {
  list: () => apiRequest<Project[]>("/v1/projects"),
  dashboard: <T>(projectId: string) => apiRequest<T>(`/v1/projects/${projectId}/dashboard`),
};
