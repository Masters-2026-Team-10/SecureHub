import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  beginOrganizationSignIn,
  completeOrganizationSignIn,
  organizationSignInUrl,
} from "../../src/auth/cognitoOAuth";

const STATE_KEY = "securehub.organization.state";
const VERIFIER_KEY = "securehub.organization.verifier";
const DEFAULT_DOMAIN =
  "https://ap-southeast-2testpool.auth.ap-southeast-2.amazoncognito.com";

beforeEach(() => {
  vi.stubEnv("VITE_COGNITO_FORCE_TEST", "true");
  vi.stubEnv("VITE_AUTH_PROVIDER", "cognito");
  vi.stubEnv("VITE_COGNITO_USER_POOL_ID", "ap-southeast-2_TestPool");
  vi.stubEnv("VITE_COGNITO_USER_POOL_CLIENT_ID", "test-client-id");
  vi.stubEnv("VITE_COGNITO_DOMAIN", "");
  sessionStorage.clear();
  window.history.replaceState({}, "", "/");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("organization sign-in request", () => {
  it("derives Cognito's default hosted-UI domain from the pool id", async () => {
    const url = new URL(await organizationSignInUrl());
    expect(url.origin).toBe(DEFAULT_DOMAIN);
    expect(url.pathname).toBe("/oauth2/authorize");
    expect(url.searchParams.get("identity_provider")).toBe("Google");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe("test-client-id");
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("redirect_uri")).toBe(
      `${window.location.origin}/`,
    );
  });

  it("keeps a random state between the request and the return", async () => {
    const url = new URL(await organizationSignInUrl());
    const state = url.searchParams.get("state");
    expect(state).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(sessionStorage.getItem(STATE_KEY)).toBe(state);
    expect(
      new URL(await organizationSignInUrl()).searchParams.get("state"),
    ).not.toBe(state);
  });

  it("sends a PKCE S256 challenge, never the verifier", async () => {
    const url = new URL(await organizationSignInUrl());
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    const challenge = url.searchParams.get("code_challenge") || "";
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const verifier = sessionStorage.getItem(VERIFIER_KEY) || "";
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.search).not.toContain(verifier);

    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(verifier),
    );
    const expected = btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    expect(challenge).toBe(expected);
  });

  it("uses an explicit hosted-UI domain when one is configured", async () => {
    vi.stubEnv("VITE_COGNITO_DOMAIN", "https://login.example.com/");
    expect(new URL(await organizationSignInUrl()).origin).toBe(
      "https://login.example.com",
    );
  });

  it("refuses to start when the pool is not configured", async () => {
    vi.stubEnv("VITE_COGNITO_USER_POOL_CLIENT_ID", "");
    await expect(beginOrganizationSignIn()).rejects.toThrow(/not configured/);
  });
});

describe("organization sign-in return", () => {
  it("ignores ordinary page loads", async () => {
    await expect(completeOrganizationSignIn()).resolves.toBeNull();
  });

  it("explains a cancelled sign-in without echoing URL text", async () => {
    window.history.replaceState(
      {},
      "",
      "/?error=access_denied&error_description=%3Cscript%3E",
    );
    await expect(completeOrganizationSignIn()).rejects.toThrow(
      "Organization sign-in was cancelled.",
    );
    expect(window.location.search).toBe("");
  });

  it("rejects a state that does not match this browser", async () => {
    sessionStorage.setItem(STATE_KEY, "expected");
    sessionStorage.setItem(VERIFIER_KEY, "verifier-1");
    window.history.replaceState({}, "", "/?code=code-1&state=other");
    await expect(completeOrganizationSignIn()).rejects.toThrow(
      /no longer valid/,
    );
    expect(window.location.search).toBe("");
  });

  it("rejects a return whose PKCE verifier is gone", async () => {
    sessionStorage.setItem(STATE_KEY, "state-1");
    window.history.replaceState({}, "", "/?code=code-1&state=state-1");
    await expect(completeOrganizationSignIn()).rejects.toThrow(
      /no longer valid/,
    );
    expect(window.location.search).toBe("");
  });

  it("exchanges the code for an ID token and clears the URL", async () => {
    sessionStorage.setItem(STATE_KEY, "state-1");
    sessionStorage.setItem(VERIFIER_KEY, "verifier-1");
    window.history.replaceState({}, "", "/?code=code-1&state=state-1");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id_token: "id-token-1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(completeOrganizationSignIn()).resolves.toBe("id-token-1");

    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toBe(`${DEFAULT_DOMAIN}/oauth2/token`);
    const body = String((init as RequestInit).body);
    expect(body).toContain("grant_type=authorization_code");
    expect(body).toContain("code=code-1");
    expect(body).toContain("code_verifier=verifier-1");
    expect(body).toContain(
      `redirect_uri=${encodeURIComponent(`${window.location.origin}/`)}`,
    );
    expect(window.location.search).toBe("");
    expect(sessionStorage.getItem(STATE_KEY)).toBeNull();
    expect(sessionStorage.getItem(VERIFIER_KEY)).toBeNull();
  });

  it("reports a failed exchange instead of returning an empty token", async () => {
    sessionStorage.setItem(STATE_KEY, "state-1");
    sessionStorage.setItem(VERIFIER_KEY, "verifier-1");
    window.history.replaceState({}, "", "/?code=code-1&state=state-1");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("nope", { status: 400 }),
    );
    await expect(completeOrganizationSignIn()).rejects.toThrow(
      "Organization sign-in could not be completed. Try again.",
    );
  });

  it("rejects a token response without an identity token", async () => {
    sessionStorage.setItem(STATE_KEY, "state-1");
    sessionStorage.setItem(VERIFIER_KEY, "verifier-1");
    window.history.replaceState({}, "", "/?code=code-1&state=state-1");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ access_token: "only-access" }), {
        status: 200,
      }),
    );
    await expect(completeOrganizationSignIn()).rejects.toThrow(
      /identity token/,
    );
  });
});
