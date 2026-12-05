import { acquireCsrfToken, apiRequest, clearCsrfToken } from "../client";
import type { LoginSession, SessionUser } from "../../types/domain";
import {
  cognitoConfirmPasswordReset,
  cognitoConfirmSignUp,
  cognitoIdToken,
  cognitoRequestPasswordReset,
  cognitoResendSignUpCode,
  cognitoRespondToChallenge,
  cognitoSignIn,
  cognitoSignOut,
  cognitoSignUp,
  isCognitoEnabled,
  isCognitoSignUpEnabled,
} from "../../auth/cognito";
import {
  parseCurrentUser,
  parseSignInResult,
  type AuthChallengeName,
  type SignInResult,
  type SignUpResult,
} from "../schemas";

export interface AuthenticationConfig {
  provider: string;
  passwordChange?: boolean;
  /** True only when the provider can email a reset code (Cognito). */
  passwordReset?: boolean;
  /** True only when self sign-up is enabled for this workspace (Cognito). */
  signUp?: boolean;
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

async function completeSession(result: SignInResult): Promise<SignInResult> {
  if (result.kind === "session") {
    clearCsrfToken();
    try {
      await acquireCsrfToken();
    } catch {
      // Best-effort: a CSRF acquisition failure does not reject a successful session.
    }
  }
  return result;
}

/** Self sign-up exists only for the Cognito provider. */
const noSignUp = (): Promise<never> =>
  Promise.reject(new Error("Self sign-up is not available in this workspace."));

/** One hosted-UI return per page load, however many effects ask for it. */
let organizationReturn: Promise<LoginSession | null> | null = null;

async function finishOrganizationSignIn(): Promise<LoginSession | null> {
  const { completeOrganizationSignIn } =
    await import("../../auth/cognitoOAuth");
  const idToken = await completeOrganizationSignIn();
  if (!idToken) return null;
  const result = await createCognitoSession(idToken);
  return result.kind === "session" ? result.session : null;
}

async function createCognitoSession(idToken: string): Promise<SignInResult> {
  const session = await apiRequest<SignInResult>(
    "/v1/auth/cognito/session",
    post({ idToken }),
    undefined,
    parseSignInResult,
  );
  if (session.kind !== "session") {
    throw new Error("The authentication service returned an invalid session.");
  }
  // The session user came from Cognito; /auth/me reports the same provider.
  return completeSession({
    kind: "session",
    session: {
      ...session.session,
      user: { ...session.session.user, provider: "cognito" },
    },
  });
}

async function exchangeCognitoSession(
  result: SignInResult,
): Promise<SignInResult> {
  if (result.kind !== "session") return result;
  const idToken = await cognitoIdToken();
  if (!idToken) throw new Error("Cognito did not return an identity token.");
  try {
    return await createCognitoSession(idToken);
  } finally {
    await cognitoSignOut().catch(() => undefined);
  }
}

export const authenticationApi = {
  configuration: async (): Promise<AuthenticationConfig> => {
    const config = await apiRequest<AuthenticationConfig>("/v1/auth/config");
    if (config.provider === "cognito") {
      return {
        ...config,
        passwordChange: false,
        passwordReset: isCognitoEnabled(),
        signUp: isCognitoSignUpEnabled(),
      };
    }
    return config;
  },
  currentUser: () =>
    apiRequest<SessionUser>("/v1/auth/me", {}, undefined, parseCurrentUser),
  csrfToken: acquireCsrfToken,
  login: async (email: string, password: string) =>
    isCognitoEnabled()
      ? exchangeCognitoSession(await cognitoSignIn(email, password))
      : completeSession(
          await apiRequest<SignInResult>(
            "/v1/auth/login",
            post({ email, password }),
            undefined,
            parseSignInResult,
          ),
        ),
  respondToChallenge: async (answer: ChallengeAnswer) =>
    isCognitoEnabled()
      ? exchangeCognitoSession(await cognitoRespondToChallenge(answer))
      : completeSession(
          await apiRequest<SignInResult>(
            "/v1/auth/challenge",
            post(answer),
            undefined,
            parseSignInResult,
          ),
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
      ? Promise.reject(
          new Error(
            "Change this password through your Cognito account settings.",
          ),
        )
      : apiRequest<void>(
          "/v1/auth/password/change",
          post({ currentPassword, newPassword }),
        ),
  logout: async () => {
    try {
      await apiRequest<void>("/v1/auth/logout", { method: "POST" });
    } finally {
      clearCsrfToken();
      if (isCognitoEnabled()) {
        await cognitoSignOut().catch(() => undefined);
      }
    }
  },
  signUp: async (
    email: string,
    password: string,
    name = "",
  ): Promise<SignUpResult> => {
    if (!isCognitoEnabled()) return noSignUp();
    const result = await cognitoSignUp(email, password, name);
    return result.kind === "confirmation"
      ? result
      : exchangeCognitoSession(result);
  },
  confirmSignUp: async (
    email: string,
    code: string,
    password: string,
  ): Promise<SignInResult> => {
    if (!isCognitoEnabled()) return noSignUp();
    return exchangeCognitoSession(
      await cognitoConfirmSignUp(email, code, password),
    );
  },
  resendSignUpCode: (email: string): Promise<void> =>
    isCognitoEnabled() ? cognitoResendSignUpCode(email) : noSignUp(),
  /** Sends the browser to Cognito's hosted UI with Google as the provider. */
  organizationSignIn: async (): Promise<void> => {
    const { beginOrganizationSignIn } = await import("../../auth/cognitoOAuth");
    await beginOrganizationSignIn();
  },
  /**
   * Completes a hosted-UI return when the URL carries a code or an error.
   * Returns null on a normal page load, before the OAuth chunk is downloaded.
   */
  completeOrganizationSignIn: (): Promise<LoginSession | null> => {
    const query = new URLSearchParams(window.location.search);
    if (!query.has("code") && !query.has("error")) return Promise.resolve(null);
    // StrictMode mounts the restore effect twice in development; one code must
    // be exchanged once.
    organizationReturn ??= finishOrganizationSignIn();
    return organizationReturn;
  },
};
