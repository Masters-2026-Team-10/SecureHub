import { apiRequest } from "../client";
import type { Finding } from "../../types/domain";

export const findingsApi = {
  list: (projectId: string, signal?: AbortSignal) =>
    apiRequest<Finding[]>(`/v1/projects/${projectId}/findings`, {}, signal),
  analysis: <T>(projectId: string, findingId: string) =>
    apiRequest<T>(`/v1/projects/${projectId}/findings/${findingId}/analysis`),
};
