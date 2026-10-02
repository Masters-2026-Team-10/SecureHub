import { apiRequest } from "../client";
import type { Scan } from "../../types/domain";

export const scansApi = {
  list: (projectId: string, signal?: AbortSignal) =>
    apiRequest<Scan[]>(`/v1/projects/${projectId}/scans`, {}, signal),
  runProfile: (projectId: string, profileId: string) =>
    apiRequest<Scan>(
      `/v1/projects/${projectId}/scan-profiles/${profileId}/run`,
      { method: "POST" },
    ),
};
