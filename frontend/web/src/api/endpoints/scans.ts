import { apiRequest } from "../client";
import type { Scan } from "../../types/domain";
import type {
  ScanProfile,
  ScanProfileInput,
} from "../../features/scans/scan.types";

export const scansApi = {
  list: (projectId: string, signal?: AbortSignal) =>
    apiRequest<Scan[]>(`/v1/projects/${projectId}/scans`, {}, signal),
  profiles: (projectId: string) =>
    apiRequest<ScanProfile[]>(`/v1/projects/${projectId}/scan-profiles`),
  createProfile: (projectId: string, input: ScanProfileInput) =>
    apiRequest<ScanProfile>(`/v1/projects/${projectId}/scan-profiles`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateProfile: (
    projectId: string,
    profileId: string,
    input: ScanProfileInput,
  ) =>
    apiRequest<ScanProfile>(
      `/v1/projects/${projectId}/scan-profiles/${profileId}`,
      { method: "PUT", body: JSON.stringify(input) },
    ),
  deleteProfile: (projectId: string, profileId: string) =>
    apiRequest<void>(
      `/v1/projects/${projectId}/scan-profiles/${profileId}`,
      { method: "DELETE" },
    ),
  runProfile: (projectId: string, profileId: string) =>
    apiRequest<{ requestId: string; status: string }>(
      `/v1/projects/${projectId}/scan-profiles/${profileId}/run`,
      { method: "POST" },
    ),
};
