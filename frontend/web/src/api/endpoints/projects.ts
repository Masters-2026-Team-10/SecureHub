import { apiRequest } from "../client";
import type {
  GlobalDocuments,
  Project,
  ProjectMembers,
  ProjectRole,
  Repository,
  SecurityDocument,
} from "../../types/domain";

export const projectsApi = {
  list: () => apiRequest<Project[]>("/v1/projects"),
  create: (name: string) =>
    apiRequest<Project>("/v1/projects", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  repositories: (projectId: string) =>
    apiRequest<Repository[]>(`/v1/projects/${projectId}/repositories`),
  addRepository: (
    projectId: string,
    input: { name: string; clone_url: string; default_branch: string },
  ) =>
    apiRequest<Repository>(`/v1/projects/${projectId}/repositories`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  repositoryDefaultBranch: (
    projectId: string,
    cloneUrl: string,
    signal?: AbortSignal,
  ) =>
    apiRequest<{ defaultBranch: string }>(
      `/v1/projects/${projectId}/repositories/default-branch?clone_url=${encodeURIComponent(cloneUrl)}`,
      {},
      signal,
    ),
  updateRepositoryBranch: (
    projectId: string,
    repositoryId: string,
    defaultBranch: string,
  ) =>
    apiRequest<Repository>(
      `/v1/projects/${projectId}/repositories/${repositoryId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ default_branch: defaultBranch }),
      },
    ),
  members: (projectId: string, signal?: AbortSignal) =>
    apiRequest<ProjectMembers>(`/v1/projects/${projectId}/members`, {}, signal),
  updateMember: (projectId: string, userId: string, role: ProjectRole) =>
    apiRequest<{ saved: boolean }>(
      `/v1/projects/${projectId}/members/${userId}`,
      { method: "PUT", body: JSON.stringify({ role }) },
    ),
  invite: (projectId: string, input: { email: string; role: ProjectRole }) =>
    apiRequest<{
      accepted?: boolean;
      temporaryPassword?: string | null;
      warning?: string;
    }>(`/v1/projects/${projectId}/invitations`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  documents: (projectId: string) =>
    apiRequest<SecurityDocument[]>(
      `/v1/projects/${projectId}/security-documents`,
    ),
  addDocument: (projectId: string, input: { title: string; url: string }) =>
    apiRequest<SecurityDocument>(
      `/v1/projects/${projectId}/security-documents`,
      { method: "POST", body: JSON.stringify(input) },
    ),
  removeDocument: (projectId: string, documentId: string) =>
    apiRequest<void>(
      `/v1/projects/${projectId}/security-documents/${documentId}`,
      { method: "DELETE" },
    ),
  globalDocuments: () => apiRequest<GlobalDocuments>("/v1/security-documents"),
  addGlobalDocument: (input: { title: string; url: string }) =>
    apiRequest<SecurityDocument>("/v1/security-documents", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  removeGlobalDocument: (documentId: string) =>
    apiRequest<void>(`/v1/security-documents/${documentId}`, {
      method: "DELETE",
    }),
};
