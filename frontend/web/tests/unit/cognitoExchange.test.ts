import { afterEach, expect, it, vi } from "vitest";

// Amplify is mocked: these tests cover what SecureHub does around it.
const amplify = vi.hoisted(() => ({
  signIn: vi.fn(),
  confirmSignIn: vi.fn(),
  fetchAuthSession: vi.fn(),
  signOut: vi.fn(async () => undefined),
  setKeyValueStorage: vi.fn(),
}));
vi.mock("aws-amplify", () => ({ Amplify: { configure: vi.fn() } }));
vi.mock("aws-amplify/auth", () => ({
  signIn: amplify.signIn,
  confirmSignIn: amplify.confirmSignIn,
  fetchAuthSession: amplify.fetchAuthSession,
  signOut: amplify.signOut,
  signUp: vi.fn(),
  confirmSignUp: vi.fn(),
}));
vi.mock("aws-amplify/auth/cognito", () => ({
  cognitoUserPoolsTokenProvider: {
    setKeyValueStorage: amplify.setKeyValueStorage,
  },
}));

import { cognitoAuthenticationApi } from "../../src/api/endpoints/cognitoAuthentication";

afterEach(() => {
  vi.restoreAllMocks();
});

const sessionResponse = () =>
  new Response(
    JSON.stringify({
      token: "server-session",
      expiresAt: "2026-10-15T12:00:00Z",
      user: { id: "u1", email: "dev@example.com", displayName: "Dev" },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );

const watchStorage = () => [
  vi.spyOn(localStorage, "setItem"),
  vi.spyOn(sessionStorage, "setItem"),
];

it("keeps Amplify tokens in memory, never in browser storage", async () => {
  const writes = watchStorage();
  const storage = amplify.setKeyValueStorage.mock.calls[0][0];
  await storage.setItem("idToken", "secret");
  expect(await storage.getItem("idToken")).toBe("secret");
  writes.forEach((write) => expect(write).not.toHaveBeenCalled());
  await storage.clear();
  expect(await storage.getItem("idToken")).toBeNull();
});

it("exchanges the Cognito ID token for a SecureHub session and drops Amplify's copy", async () => {
  const writes = watchStorage();
  amplify.signIn.mockResolvedValue({ isSignedIn: true, nextStep: {} });
  amplify.fetchAuthSession.mockResolvedValue({
    tokens: { idToken: { toString: () => "cognito-id-token" } },
  });
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(sessionResponse());

  const result = await cognitoAuthenticationApi.login(
    "dev@example.com",
    "a-long-password",
  );

  expect(result).toEqual({
    status: "signedIn",
    session: expect.objectContaining({
      user: expect.objectContaining({ email: "dev@example.com" }),
    }),
  });
  const [url, init] = fetch.mock.calls[0];
  expect(String(url)).toContain("/api/v1/auth/cognito/session");
  expect(JSON.parse(String(init?.body))).toEqual({
    idToken: "cognito-id-token",
  });
  expect(amplify.signOut).toHaveBeenCalled();
  writes.forEach((write) => expect(write).not.toHaveBeenCalled());
});

it("still signs Amplify out when the backend refuses the token", async () => {
  amplify.signIn.mockResolvedValue({ isSignedIn: true, nextStep: {} });
  amplify.fetchAuthSession.mockResolvedValue({
    tokens: { idToken: { toString: () => "cognito-id-token" } },
  });
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ detail: "invalid Cognito token" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    }),
  );
  amplify.signOut.mockClear();

  await expect(
    cognitoAuthenticationApi.login("dev@example.com", "a-long-password"),
  ).rejects.toThrow();
  expect(amplify.signOut).toHaveBeenCalled();
});

it("asks for an authenticator code without contacting the backend", async () => {
  amplify.signIn.mockResolvedValue({
    isSignedIn: false,
    nextStep: { signInStep: "CONFIRM_SIGN_IN_WITH_TOTP_CODE" },
  });
  const fetch = vi.spyOn(globalThis, "fetch");
  expect(
    await cognitoAuthenticationApi.login("dev@example.com", "a-long-password"),
  ).toEqual({ status: "totpCode" });
  expect(fetch).not.toHaveBeenCalled();
});
