import { apiRequest } from "../client";

export const notificationsApi = {
  list: <T = unknown>(projectId: string, signal?: AbortSignal) =>
    apiRequest<T>(`/v1/projects/${projectId}/notifications`, {}, signal),
  markAllRead: (projectId: string) =>
    apiRequest<void>(`/v1/projects/${projectId}/notifications/read-all`, {
      method: "POST",
    }),
};
