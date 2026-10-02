import { apiRequest } from "../client";
import type { LoginSession, SessionUser } from "../../types/domain";
import { parseCurrentUser } from "../schemas";

export interface AuthenticationConfig {
  provider: string;
}

export const authenticationApi = {
  configuration: () => apiRequest<AuthenticationConfig>("/v1/auth/config"),
  currentUser: () =>
    apiRequest<SessionUser>("/v1/auth/me", {}, undefined, parseCurrentUser),
  login: (email: string, password: string) =>
    apiRequest<LoginSession>("/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  logout: () => apiRequest<void>("/v1/auth/logout", { method: "POST" }),
};
