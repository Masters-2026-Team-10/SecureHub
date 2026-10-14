// AWS Cognito sign-in through Amplify (PR #13). Loaded on demand only when the
// Cognito pool is configured, so the database sign-in path never ships Amplify.
import { Amplify } from "aws-amplify";
import {
  confirmSignIn,
  confirmSignUp,
  fetchAuthSession,
  getCurrentUser,
  signIn,
  signOut,
  signUp,
  updatePassword,
} from "aws-amplify/auth";
import { cognitoConfig } from "../../config/cognito";
import type { LoginSession, SessionUser } from "../../types/domain";

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: cognitoConfig.userPoolId ?? "",
      userPoolClientId: cognitoConfig.userPoolClientId ?? "",
    },
  },
});

export type LoginResult =
  | { status: "signedIn"; session: LoginSession }
  | { status: "totpSetup"; setupUri: string }
  | { status: "totpCode" };

async function currentSession(fallbackEmail: string): Promise<LoginSession> {
  const user = await getCurrentUser();
  const session = await fetchAuthSession();
  const expiresAt = session.tokens?.accessToken?.payload.exp;
  return {
    user: {
      id: user.userId,
      email: user.signInDetails?.loginId ?? fallbackEmail,
      displayName: user.username,
      provider: "cognito",
    },
    expiresAt: expiresAt
      ? new Date(expiresAt * 1000).toISOString()
      : new Date().toISOString(),
  };
}

export const cognitoAuthenticationApi = {
  currentUser: async (): Promise<SessionUser> =>
    (await currentSession("")).user,

  login: async (email: string, password: string): Promise<LoginResult> => {
    const result = await signIn({ username: email, password });
    if (result.isSignedIn)
      return { status: "signedIn", session: await currentSession(email) };
    if (result.nextStep.signInStep === "CONTINUE_SIGN_IN_WITH_TOTP_SETUP")
      return {
        status: "totpSetup",
        setupUri: result.nextStep.totpSetupDetails
          .getSetupUri("SecureHub", email)
          .toString(),
      };
    if (result.nextStep.signInStep === "CONFIRM_SIGN_IN_WITH_TOTP_CODE")
      return { status: "totpCode" };
    throw new Error(
      `Unsupported authentication step: ${result.nextStep.signInStep}`,
    );
  },

  confirmTOTP: async (code: string): Promise<LoginResult> => {
    const result = await confirmSignIn({ challengeResponse: code });
    if (!result.isSignedIn)
      throw new Error(
        `Authentication is not complete: ${result.nextStep.signInStep}`,
      );
    return { status: "signedIn", session: await currentSession("") };
  },

  register: async (
    email: string,
    password: string,
    name: string,
  ): Promise<void> => {
    await signUp({
      username: email,
      password,
      options: { userAttributes: { email, name } },
    });
  },

  confirmRegistration: async (email: string, code: string): Promise<void> => {
    await confirmSignUp({ username: email, confirmationCode: code });
  },

  changePassword: async (
    oldPassword: string,
    newPassword: string,
  ): Promise<void> => {
    await updatePassword({ oldPassword, newPassword });
  },

  logout: async (): Promise<void> => {
    await signOut();
  },
};
