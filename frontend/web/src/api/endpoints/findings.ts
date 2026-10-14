import { apiRequest } from "../client";
import { FINDINGS_LIMIT } from "../limits";
import type { Finding } from "../../types/domain";

export const findingsApi = {
  list: (projectId: string, signal?: AbortSignal) =>
    apiRequest<Finding[]>(
      `/v1/projects/${projectId}/findings?limit=${FINDINGS_LIMIT}`,
      {},
      signal,
    ),
  analysis: <T>(projectId: string, findingId: string) =>
    apiRequest<T>(`/v1/projects/${projectId}/findings/${findingId}/analysis`),
};
