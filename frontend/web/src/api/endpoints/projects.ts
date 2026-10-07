import { apiRequest } from "../client";
import type { Project } from "../../types/domain";

export const projectsApi = {
  list: () => apiRequest<Project[]>("/v1/projects"),
  create: (name: string) =>
    apiRequest<Project>("/v1/projects", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  dashboard: <T>(projectId: string) =>
    apiRequest<T>(`/v1/projects/${projectId}/dashboard`),
};
