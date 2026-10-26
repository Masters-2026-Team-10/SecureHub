import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sdkMocks = vi.hoisted(() => ({
  configure: vi.fn(),
  signIn: vi.fn(),
  confirmSignIn: vi.fn(),
  getCurrentUser: vi.fn(),
  fetchAuthSession: vi.fn(),
  resetPassword: vi.fn(),
  confirmResetPassword: vi.fn(),
  updatePassword: vi.fn(),
  signOut: vi.fn(),
  signUp: vi.fn(),
  confirmSignUp: vi.fn(),
  resendSignUpCode: vi.fn(),
}));

vi.mock("../../src/auth/cognitoSdk", () => ({
  Amplify: { configure: sdkMocks.configure },
  signIn: sdkMocks.signIn,
  confirmSignIn: sdkMocks.confirmSignIn,
  getCurrentUser: sdkMocks.getCurrentUser,
  fetchAuthSession: sdkMocks.fetchAuthSession,
  resetPassword: sdkMocks.resetPassword,
  confirmResetPassword: sdkMocks.confirmResetPassword,
  updatePassword: sdkMocks.updatePassword,
  signOut: sdkMocks.signOut,
  signUp: sdkMocks.signUp,
  confirmSignUp: sdkMocks.confirmSignUp,
  resendSignUpCode: sdkMocks.resendSignUpCode,
}));

import { apiRequest } from "../../src/api/client";
import { authenticationApi } from "../../src/api/endpoints/authentication";
import {
  isCognitoEnabled,
  isCognitoSignUpEnabled,
} from "../../src/auth/cognito";

describe("Cognito authentication integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("VITE_COGNITO_FORCE_TEST", "true");
    vi.stubEnv("VITE_COGNITO_USER_POOL_ID", "ap-southeast-2_TestPool");
    vi.stubEnv("VITE_COGNITO_USER_POOL_CLIENT_ID", "test-client-id-123");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("enables Cognito mode when pool and client IDs are configured", () => {
    expect(isCognitoEnabled()).toBe(true);
  });

  it("completes Cognito sign-in and attaches the ID token as a Bearer header on API requests", async () => {
    sdkMocks.signIn.mockResolvedValue({ isSignedIn: true });
    sdkMocks.getCurrentUser.mockResolvedValue({
      userId: "sub-123",
      username: "sub-123",
      signInDetails: { loginId: "alice@example.com" },
    });
    sdkMocks.fetchAuthSession.mockResolvedValue({
      tokens: {
        idToken: {
          payload: {
            email: "alice@example.com",
            name: "Alice Security",
            exp: 1900000000,
          },
          toString: () => "eyJ.cognito.idtoken",
        },
      },
    });

    const loginResult = await authenticationApi.login(
      "alice@example.com",
      "Secret123!",
    );
    expect(sdkMocks.configure).toHaveBeenCalledWith({
      Auth: {
        Cognito: {
          userPoolId: "ap-southeast-2_TestPool",
          userPoolClientId: "test-client-id-123",
        },
      },
    });
    expect(loginResult).toEqual({
      kind: "session",
      session: {
        user: {
          id: "sub-123",
          email: "alice@example.com",
          displayName: "Alice Security",
          provider: "cognito",
        },
        expiresAt: new Date(1900000000 * 1000).toISOString(),
      },
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify([{ id: "p1", name: "Demo", role: "OWNER" }]),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );

    await apiRequest("/v1/projects");
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/v1/projects",
      expect.objectContaining({
        credentials: "include",
        headers: expect.objectContaining({
          Authorization: "Bearer eyJ.cognito.idtoken",
        }),
      }),
    );
  });

  it("maps Cognito NEW_PASSWORD_REQUIRED and TOTP challenges and completes them via confirmSignIn", async () => {
    sdkMocks.signIn.mockResolvedValueOnce({
      isSignedIn: false,
      nextStep: {
        signInStep: "CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED",
      },
    });

    const firstStep = await authenticationApi.login(
      "alice@example.com",
      "TempPass123!",
    );
    expect(firstStep).toEqual({
      kind: "challenge",
      challenge: { name: "NEW_PASSWORD_REQUIRED" },
    });

    sdkMocks.confirmSignIn.mockResolvedValueOnce({
      isSignedIn: false,
      nextStep: {
        signInStep: "CONFIRM_SIGN_IN_WITH_TOTP_CODE",
      },
    });

    const secondStep = await authenticationApi.respondToChallenge({
      challenge: "NEW_PASSWORD_REQUIRED",
      newPassword: "NewSecurePassword123!",
    });
    expect(sdkMocks.confirmSignIn).toHaveBeenCalledWith({
      challengeResponse: "NewSecurePassword123!",
    });
    expect(secondStep).toEqual({
      kind: "challenge",
      challenge: { name: "SOFTWARE_TOKEN_MFA", destination: undefined },
    });
  });

  it("carries the authenticator setup code through MFA enrolment and verifies it", async () => {
    sdkMocks.signIn.mockResolvedValueOnce({
      isSignedIn: false,
      nextStep: {
        signInStep: "CONTINUE_SIGN_IN_WITH_TOTP_SETUP",
        totpSetupDetails: {
          getSetupUri: () =>
            "otpauth://totp/SecureHub:alice@example.com?secret=JBSWY3DPEHPK3PXP&issuer=SecureHub",
        },
      },
    });
    const step = await authenticationApi.login(
      "alice@example.com",
      "Secret123!",
    );
    expect(step).toEqual({
      kind: "challenge",
      challenge: {
        name: "MFA_SETUP",
        setupUri:
          "otpauth://totp/SecureHub:alice@example.com?secret=JBSWY3DPEHPK3PXP&issuer=SecureHub",
      },
    });

    sdkMocks.confirmSignIn.mockResolvedValueOnce({ isSignedIn: true });
    sdkMocks.getCurrentUser.mockResolvedValue({
      userId: "sub-123",
      username: "sub-123",
      signInDetails: { loginId: "alice@example.com" },
    });
    sdkMocks.fetchAuthSession.mockResolvedValue({
      tokens: {
        idToken: {
          payload: { email: "alice@example.com", exp: 1900000000 },
          toString: () => "eyJ.cognito.idtoken",
        },
      },
    });
    const done = await authenticationApi.respondToChallenge({
      challenge: "MFA_SETUP",
      code: "123456",
    });
    expect(sdkMocks.confirmSignIn).toHaveBeenCalledWith({
      challengeResponse: "123456",
    });
    expect(done.kind).toBe("session");
  });

  it("delegates password reset, password change, and sign-out to Cognito", async () => {
    await authenticationApi.requestPasswordReset("alice@example.com");
    expect(sdkMocks.resetPassword).toHaveBeenCalledWith({
      username: "alice@example.com",
    });

    await authenticationApi.confirmPasswordReset(
      "alice@example.com",
      "123456",
      "ResetPassword123!",
    );
    expect(sdkMocks.confirmResetPassword).toHaveBeenCalledWith({
      username: "alice@example.com",
      confirmationCode: "123456",
      newPassword: "ResetPassword123!",
    });

    await authenticationApi.changePassword("OldPass123!", "NewPass123!");
    expect(sdkMocks.updatePassword).toHaveBeenCalledWith({
      oldPassword: "OldPass123!",
      newPassword: "NewPass123!",
    });

    await authenticationApi.logout();
    expect(sdkMocks.signOut).toHaveBeenCalledOnce();
  });

  it("registers and confirms a new account, then signs in", async () => {
    sdkMocks.signUp.mockResolvedValue({
      isSignUpComplete: false,
      nextStep: {
        signUpStep: "CONFIRM_SIGN_UP",
        codeDeliveryDetails: { destination: "a***@example.com" },
      },
    });
    expect(
      await authenticationApi.signUp("alice@example.com", "Secret123!"),
    ).toEqual({ kind: "confirmation", destination: "a***@example.com" });
    expect(sdkMocks.signUp).toHaveBeenCalledWith({
      username: "alice@example.com",
      password: "Secret123!",
      options: { userAttributes: { email: "alice@example.com" } },
    });

    sdkMocks.confirmSignUp.mockResolvedValue({ isSignUpComplete: true });
    sdkMocks.signIn.mockResolvedValue({ isSignedIn: true });
    sdkMocks.getCurrentUser.mockResolvedValue({
      userId: "sub-123",
      username: "sub-123",
      signInDetails: { loginId: "alice@example.com" },
    });
    sdkMocks.fetchAuthSession.mockResolvedValue({
      tokens: {
        idToken: {
          payload: { email: "alice@example.com", exp: 1900000000 },
          toString: () => "eyJ.cognito.idtoken",
        },
      },
    });

    const result = await authenticationApi.confirmSignUp(
      "alice@example.com",
      "123456",
      "Secret123!",
    );
    expect(sdkMocks.confirmSignUp).toHaveBeenCalledWith({
      username: "alice@example.com",
      confirmationCode: "123456",
    });
    expect(sdkMocks.signIn).toHaveBeenCalledWith({
      username: "alice@example.com",
      password: "Secret123!",
    });
    expect(result.kind).toBe("session");
  });

  it("resends the sign-up code and explains known sign-up failures", async () => {
    await authenticationApi.resendSignUpCode("alice@example.com");
    expect(sdkMocks.resendSignUpCode).toHaveBeenCalledWith({
      username: "alice@example.com",
    });

    sdkMocks.signUp.mockRejectedValueOnce(
      Object.assign(new Error("User already exists"), {
        name: "UsernameExistsException",
      }),
    );
    await expect(
      authenticationApi.signUp("alice@example.com", "Secret123!"),
    ).rejects.toThrow("An account with this email already exists.");

    sdkMocks.signUp.mockRejectedValueOnce(
      Object.assign(
        new Error(
          "Password does not conform to policy: Password not long enough",
        ),
        { name: "InvalidPasswordException" },
      ),
    );
    await expect(
      authenticationApi.signUp("alice@example.com", "short"),
    ).rejects.toThrow("Password does not conform to policy");
  });

  it("advertises self sign-up only when VITE_COGNITO_SIGNUP enables it", async () => {
    vi.stubEnv("VITE_COGNITO_SIGNUP", "");
    expect(isCognitoSignUpEnabled()).toBe(false);
    vi.stubEnv("VITE_COGNITO_SIGNUP", "true");
    expect(isCognitoSignUpEnabled()).toBe(true);

    sdkMocks.fetchAuthSession.mockResolvedValue({});
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ provider: "database" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await authenticationApi.configuration()).toMatchObject({
      provider: "cognito",
      passwordReset: true,
      signUp: true,
    });
  });
});
