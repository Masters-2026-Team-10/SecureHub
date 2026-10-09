import {
  confirmSignIn,
  confirmSignUp,
  fetchAuthSession,
  getCurrentUser,
  signIn,
  signOut,
  signUp,
} from "aws-amplify/auth";

import type { LoginSession, SessionUser } from "../../types/domain";

export interface AuthenticationConfig {
  provider: string;
}

export type LoginResult =
  | {
      status: "signedIn";
      session: LoginSession;
    }
  | {
      status: "totpSetup";
      setupUri: string;
    }
  | {
      status: "totpCode";
    };

export const authenticationApi = {
  configuration: async (): Promise<AuthenticationConfig> => ({
    provider: "cognito",
  }),

  currentUser: async (): Promise<SessionUser> => {
    const user = await getCurrentUser();

    return {
      id: user.userId,
      email: user.signInDetails?.loginId ?? "",
      displayName: user.username,
      provider: "cognito",
    };
  },

  login: async (
  email: string,
  password: string,
  ): Promise<LoginResult> => {
    const result = await signIn({
      username: email,
      password,
    });

    if (result.isSignedIn) {
      const user = await getCurrentUser();
      const session = await fetchAuthSession();
      const expiresAt = session.tokens?.accessToken?.payload.exp;

      return {
        status: "signedIn",
        session: {
          user: {
            id: user.userId,
            email: user.signInDetails?.loginId ?? email,
            displayName: user.username,
            provider: "cognito",
          },
          expiresAt: expiresAt
            ? new Date(expiresAt * 1000).toISOString()
            : new Date().toISOString(),
        },
      };
    }

    if (
      result.nextStep.signInStep ===
      "CONTINUE_SIGN_IN_WITH_TOTP_SETUP"
    ) {
      const setupUri =
        result.nextStep.totpSetupDetails
          .getSetupUri("SecureHub", email)
          .toString();

      return {
        status: "totpSetup",
        setupUri,
      };
    }

    if (
      result.nextStep.signInStep ===
      "CONFIRM_SIGN_IN_WITH_TOTP_CODE"
    ) {
      return {
        status: "totpCode",
      };
    }

    throw new Error(
      `Unsupported authentication step: ${result.nextStep.signInStep}`,
    );
  },
  
  confirmTOTP: async (
    code: string,
  ): Promise<LoginResult> => {
    const result = await confirmSignIn({
      challengeResponse: code,
    });

    if (!result.isSignedIn) {
      throw new Error(
        `Authentication is not complete: ${result.nextStep.signInStep}`,
      );
    }

    const user = await getCurrentUser();
    const session = await fetchAuthSession();
    const expiresAt = session.tokens?.accessToken?.payload.exp;

    return {
      status: "signedIn",
      session: {
        user: {
          id: user.userId,
          email: user.signInDetails?.loginId ?? "",
          displayName: user.username,
          provider: "cognito",
        },
        expiresAt: expiresAt
          ? new Date(expiresAt * 1000).toISOString()
          : new Date().toISOString(),
      },
    };
  },

  register: async (
    email: string,
    password: string,
    name: string,
  ): Promise<void> => {
    await signUp({
      username: email,
      password,
      options: {
        userAttributes: {
          email,
          name,
        },
      },
    });
  },

confirmRegistration: async (
    email: string,
    code: string,
  ): Promise<void> => {
    await confirmSignUp({
      username: email,
      confirmationCode: code,
    });
  },

  logout: async (): Promise<void> => {
    await signOut();
  },
  
};