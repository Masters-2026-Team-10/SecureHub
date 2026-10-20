import { apiRequest } from "../client";
import type { SessionUser } from "../../types/domain";
import {
  cognitoChangePassword,
  cognitoConfirmPasswordReset,
  cognitoCurrentUser,
  cognitoRequestPasswordReset,
  cognitoRespondToChallenge,
  cognitoSignIn,
  cognitoSignOut,
  isCognitoEnabled,
} from "../../auth/cognito";
import {
  parseCurrentUser,
  parseSignInResult,
  type AuthChallengeName,
  type SignInResult,
} from "../schemas";

export interface AuthenticationConfig {
  provider: string;
  /** True only when the provider can email a reset code (Cognito). */
  passwordReset?: boolean;
}

export type ChallengeAnswer =
  | {
      challenge: Exclude<AuthChallengeName, "NEW_PASSWORD_REQUIRED">;
      code: string;
    }
  | { challenge: "NEW_PASSWORD_REQUIRED"; newPassword: string };

const post = (body: unknown): RequestInit => ({
  method: "POST",
  body: JSON.stringify(body),
});

export const authenticationApi = {
  configuration: async (): Promise<AuthenticationConfig> => {
    const config = await apiRequest<AuthenticationConfig>("/v1/auth/config");
    if (isCognitoEnabled()) {
      return { ...config, provider: "cognito", passwordReset: true };
    }
    return config;
  },
  currentUser: () =>
    isCognitoEnabled()
      ? cognitoCurrentUser()
      : apiRequest<SessionUser>("/v1/auth/me", {}, undefined, parseCurrentUser),
  login: (email: string, password: string) =>
    isCognitoEnabled()
      ? cognitoSignIn(email, password)
      : apiRequest<SignInResult>(
          "/v1/auth/login",
          post({ email, password }),
          undefined,
          parseSignInResult,
        ),
  respondToChallenge: (answer: ChallengeAnswer) =>
    isCognitoEnabled()
      ? cognitoRespondToChallenge(answer)
      : apiRequest<SignInResult>(
          "/v1/auth/challenge",
          post(answer),
          undefined,
          parseSignInResult,
        ),
  requestPasswordReset: (email: string) =>
    isCognitoEnabled()
      ? cognitoRequestPasswordReset(email)
      : apiRequest<void>("/v1/auth/password/forgot", post({ email })),
  confirmPasswordReset: (email: string, code: string, newPassword: string) =>
    isCognitoEnabled()
      ? cognitoConfirmPasswordReset(email, code, newPassword)
      : apiRequest<void>(
          "/v1/auth/password/reset",
          post({ email, code, newPassword }),
        ),
  changePassword: (currentPassword: string, newPassword: string) =>
    isCognitoEnabled()
      ? cognitoChangePassword(currentPassword, newPassword)
      : apiRequest<void>(
          "/v1/auth/password/change",
          post({ currentPassword, newPassword }),
        ),
  logout: () =>
    isCognitoEnabled()
      ? cognitoSignOut()
      : apiRequest<void>("/v1/auth/logout", { method: "POST" }),
};
