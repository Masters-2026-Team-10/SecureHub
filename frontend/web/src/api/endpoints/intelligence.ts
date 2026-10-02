import { apiRequest } from "../client";

export const intelligenceApi = {
  insights: <T>(projectId: string) =>
    apiRequest<T>(`/v1/projects/${projectId}/insights`),
  documents: <T>(projectId: string) =>
    apiRequest<T>(`/v1/projects/${projectId}/security-documents`),
  ask: <T>(projectId: string, question: string, findingId?: string) =>
    apiRequest<T>(`/v1/projects/${projectId}/ai/chat`, {
      method: "POST",
      body: JSON.stringify({ question, finding_id: findingId || null }),
    }),
};
