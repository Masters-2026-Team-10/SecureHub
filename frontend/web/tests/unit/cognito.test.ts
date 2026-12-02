import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sdkMocks = vi.hoisted(() => ({
  configure: vi.fn(),
  setKeyValueStorage: vi.fn(),
  signIn: vi.fn(),
  confirmSignIn: vi.fn(),
  getCurrentUser: vi.fn(),
  fetchAuthSession: vi.fn(),
  resetPassword: vi.fn(),
  confirmResetPassword: vi.fn(),
  signOut: vi.fn(),
  signUp: vi.fn(),
  confirmSignUp: vi.fn(),
  resendSignUpCode: vi.fn(),
}));

vi.mock("../../src/auth/cognitoSdk", () => ({
  Amplify: { configure: sdkMocks.configure },
  cognitoUserPoolsTokenProvider: {
    setKeyValueStorage: sdkMocks.setKeyValueStorage,
  },
  signIn: sdkMocks.signIn,
  confirmSignIn: sdkMocks.confirmSignIn,
  getCurrentUser: sdkMocks.getCurrentUser,
  fetchAuthSession: sdkMocks.fetchAuthSession,
  resetPassword: sdkMocks.resetPassword,
  confirmResetPassword: sdkMocks.confirmResetPassword,
  signOut: sdkMocks.signOut,
  signUp: sdkMocks.signUp,
  confirmSignUp: sdkMocks.confirmSignUp,
  resendSignUpCode: sdkMocks.resendSignUpCode,
}));

import { apiRequest, clearCsrfToken } from "../../src/api/client";
import { authenticationApi } from "../../src/api/endpoints/authentication";
import {
  isCognitoEnabled,
  isCognitoSignUpEnabled,
  isOrganizationSignInEnabled,
} from "../../src/auth/cognito";

describe("Cognito authentication integration", () => {
  beforeEach(() => {
    clearCsrfToken();
    vi.clearAllMocks();
    vi.stubEnv("VITE_COGNITO_FORCE_TEST", "true");
    vi.stubEnv("VITE_AUTH_PROVIDER", "cognito");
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

  it("keeps older builds working when only the pool IDs are set", () => {
    vi.stubEnv("VITE_AUTH_PROVIDER", "");
    expect(isCognitoEnabled()).toBe(true);
  });

  it("reads the root .env names shared with the backend", () => {
    vi.stubEnv("VITE_AUTH_PROVIDER", "");
    vi.stubEnv("VITE_COGNITO_USER_POOL_ID", "");
    vi.stubEnv("VITE_COGNITO_USER_POOL_CLIENT_ID", "");
    vi.stubEnv("AUTH_PROVIDER", "cognito");
    vi.stubEnv("COGNITO_USER_POOL_ID", "ap-southeast-2_RootPool");
    vi.stubEnv("COGNITO_USER_POOL_CLIENT_ID", "root-client-id");

    expect(isCognitoEnabled()).toBe(true);
  });

  it("offers organization sign-in only when the workspace enables it", () => {
    vi.stubEnv("VITE_COGNITO_GOOGLE_LOGIN", "");
    expect(isOrganizationSignInEnabled()).toBe(false);
    vi.stubEnv("VITE_COGNITO_GOOGLE_LOGIN", "true");
    expect(isOrganizationSignInEnabled()).toBe(true);
    vi.stubEnv("VITE_COGNITO_GOOGLE_LOGIN", "false");
    expect(isOrganizationSignInEnabled()).toBe(false);
  });

  it("stays on database mode when the build selects it explicitly", () => {
    vi.stubEnv("VITE_AUTH_PROVIDER", "database");
    expect(isCognitoEnabled()).toBe(false);
  });

  it("uses the configured AWS pool and the default SRP sign-in flow", async () => {
    sdkMocks.signIn.mockResolvedValue({
      isSignedIn: false,
      nextStep: { signInStep: "CONFIRM_SIGN_IN_WITH_TOTP_CODE" },
    });

    await authenticationApi.login("alice@example.com", "Secret123!");

    expect(sdkMocks.setKeyValueStorage).toHaveBeenCalledOnce();
    expect(sdkMocks.configure).toHaveBeenCalledWith({
      Auth: {
        Cognito: {
          userPoolId: "ap-southeast-2_TestPool",
          userPoolClientId: "test-client-id-123",
        },
      },
    });
    expect(sdkMocks.signIn).toHaveBeenCalledWith({
      username: "alice@example.com",
      password: "Secret123!",
    });
  });

  it("exchanges the Cognito ID token once and uses the HttpOnly session for API requests", async () => {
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

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url === "/api/v1/auth/csrf-token") {
          return new Response(JSON.stringify({ csrfToken: "csrf-proof" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/v1/auth/cognito/session") {
          return new Response(
            JSON.stringify({
              expiresAt: new Date(1900000000 * 1000).toISOString(),
              user: {
                id: "securehub-user",
                email: "alice@example.com",
                displayName: "Alice Security",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify([{ id: "p1", name: "Demo", role: "OWNER" }]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      });

    const loginResult = await authenticationApi.login(
      "alice@example.com",
      "Secret123!",
    );
    // Amplify is configured once per pool (asserted above); this test covers the exchange.
    expect(loginResult).toEqual({
      kind: "session",
      session: {
        user: {
          id: "securehub-user",
          email: "alice@example.com",
          displayName: "Alice Security",
          provider: "cognito",
        },
        expiresAt: new Date(1900000000 * 1000).toISOString(),
      },
    });

    await apiRequest("/v1/projects");
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      "/api/v1/auth/cognito/session",
      expect.objectContaining({
        credentials: "include",
        body: JSON.stringify({ idToken: "eyJ.cognito.idtoken" }),
        headers: expect.not.objectContaining({
          Authorization: expect.any(String),
        }),
      }),
    );
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      "/api/v1/auth/csrf-token",
      expect.objectContaining({ credentials: "include" }),
    );
    expect(fetchSpy).toHaveBeenNthCalledWith(
      3,
      "/api/v1/projects",
      expect.objectContaining({
        credentials: "include",
        headers: expect.not.objectContaining({
          Authorization: expect.any(String),
        }),
      }),
    );
    expect(sdkMocks.signOut).toHaveBeenCalledOnce();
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
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const body = String(input).endsWith("/csrf-token")
        ? { csrfToken: "csrf-proof" }
        : {
            user: {
              id: "securehub-user",
              email: "alice@example.com",
              displayName: "alice@example.com",
            },
            expiresAt: new Date(1900000000 * 1000).toISOString(),
          };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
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

  it("uses Cognito for reset and SecureHub for session sign-out", async () => {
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

    await expect(
      authenticationApi.changePassword("OldPass123!", "NewPass123!"),
    ).rejects.toThrow("Cognito account settings");

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) =>
        String(input).endsWith("/csrf-token")
          ? new Response(JSON.stringify({ csrfToken: "csrf-proof" }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            })
          : new Response(null, { status: 204 }),
      );
    await authenticationApi.logout();
    expect(sdkMocks.signOut).toHaveBeenCalledOnce();
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      "/api/v1/auth/csrf-token",
      expect.objectContaining({ credentials: "include" }),
    );
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      "/api/v1/auth/logout",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        headers: expect.objectContaining({ "X-CSRF-Token": "csrf-proof" }),
      }),
    );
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

    await authenticationApi.signUp(
      "bob@example.com",
      "Secret123!",
      "Bob Example",
    );
    expect(sdkMocks.signUp).toHaveBeenLastCalledWith({
      username: "bob@example.com",
      password: "Secret123!",
      options: {
        userAttributes: { email: "bob@example.com", name: "Bob Example" },
      },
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
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const body = String(input).endsWith("/csrf-token")
        ? { csrfToken: "csrf-proof" }
        : {
            user: {
              id: "securehub-user",
              email: "alice@example.com",
              displayName: "alice@example.com",
            },
            expiresAt: new Date(1900000000 * 1000).toISOString(),
          };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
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

  it("lets the user choose among Cognito MFA factors", async () => {
    sdkMocks.signIn.mockResolvedValueOnce({
      isSignedIn: false,
      nextStep: {
        signInStep: "CONTINUE_SIGN_IN_WITH_MFA_SELECTION",
        allowedMFATypes: ["TOTP", "EMAIL"],
      },
    });
    expect(
      await authenticationApi.login("alice@example.com", "Secret123!"),
    ).toEqual({
      kind: "challenge",
      challenge: {
        name: "MFA_SELECTION",
        allowedMfaTypes: ["TOTP", "EMAIL"],
      },
    });

    sdkMocks.confirmSignIn.mockResolvedValueOnce({
      isSignedIn: false,
      nextStep: { signInStep: "CONFIRM_SIGN_IN_WITH_EMAIL_CODE" },
    });
    expect(
      await authenticationApi.respondToChallenge({
        challenge: "MFA_SELECTION",
        code: "EMAIL",
      }),
    ).toEqual({
      kind: "challenge",
      challenge: { name: "EMAIL_OTP", destination: undefined },
    });
    expect(sdkMocks.confirmSignIn).toHaveBeenCalledWith({
      challengeResponse: "EMAIL",
    });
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
      new Response(JSON.stringify({ provider: "cognito" }), {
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
