// AWS Cognito sign-in through Amplify (PR #13). Loaded on demand only when the
// Cognito pool is configured, so the database sign-in path never ships Amplify.
//
// Amplify proves the user's identity (password, then TOTP MFA). The Cognito ID
// token is exchanged once for the normal SecureHub session (an HttpOnly cookie),
// and Amplify's copy is then discarded: no Cognito token reaches browser storage.
import { Amplify } from "aws-amplify";
import {
  confirmSignIn,
  confirmSignUp,
  fetchAuthSession,
  signIn,
  signOut,
  signUp,
} from "aws-amplify/auth";
import { cognitoUserPoolsTokenProvider } from "aws-amplify/auth/cognito";
import { cognitoConfig } from "../../config/cognito";
import type { LoginSession } from "../../types/domain";
import { apiRequest } from "../client";
import { parseSignInResult, type SignInResult } from "../schemas";

/** Keeps Amplify's tokens in memory only, instead of its default localStorage. */
const memory = new Map<string, string>();
cognitoUserPoolsTokenProvider.setKeyValueStorage({
  setItem: async (key, value) => void memory.set(key, value),
  getItem: async (key) => memory.get(key) ?? null,
  removeItem: async (key) => void memory.delete(key),
  clear: async () => memory.clear(),
});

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

/** Trades the verified Cognito ID token for a SecureHub session cookie. */
async function exchangeForSession(): Promise<LoginSession> {
  const idToken = (await fetchAuthSession()).tokens?.idToken?.toString();
  if (!idToken) throw new Error("Cognito did not return an identity token.");
  try {
    const result = await apiRequest<SignInResult>(
      "/v1/auth/cognito/session",
      { method: "POST", body: JSON.stringify({ idToken }) },
      undefined,
      parseSignInResult,
    );
    if (result.kind !== "session")
      throw new Error("The authentication service asked for an unknown step.");
    return result.session;
  } finally {
    // SecureHub's own session now applies; drop Amplify's in-memory tokens.
    await signOut().catch(() => undefined);
  }
}

export const cognitoAuthenticationApi = {
  login: async (email: string, password: string): Promise<LoginResult> => {
    const result = await signIn({ username: email, password });
    if (result.isSignedIn)
      return { status: "signedIn", session: await exchangeForSession() };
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
    return { status: "signedIn", session: await exchangeForSession() };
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
};
