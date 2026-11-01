/**
 * Organization sign-in through the Cognito hosted UI, with Google as the
 * identity provider.
 *
 * Loaded on demand: only the button and the cheap callback check stay in the
 * initial bundle, so this round-trip code costs nothing at first paint.
 */

import { cognitoPoolConfig } from "./cognito";

/** Where the pending OAuth state lives; holds no credentials. */
const STATE_KEY = "securehub.organization.state";
/** PKCE verifier for the code exchange; it never leaves this browser. */
const VERIFIER_KEY = "securehub.organization.verifier";

interface HostedConfig {
  clientId: string;
  domain: string;
}

/**
 * Cognito's default hosted-UI prefix is the pool ID without its underscore, so
 * `ap-southeast-2_9VfPyC4Wx` maps to the regional domain below. A custom domain
 * overrides it through VITE_COGNITO_DOMAIN.
 */
function defaultDomain(poolId: string): string {
  const [region, id] = poolId.split("_", 2).map((part) => part.trim());
  if (!region || !id) return "";
  return `https://${region}${id.toLowerCase()}.auth.${region}.amazoncognito.com`;
}

function hostedConfig(): HostedConfig | null {
  const pool = cognitoPoolConfig();
  if (!pool) return null;
  const override = (import.meta.env.VITE_COGNITO_DOMAIN || "")
    .trim()
    .replace(/\/+$/, "");
  const domain = override || defaultDomain(pool.userPoolId);
  if (!domain) return null;
  return { clientId: pool.userPoolClientId, domain };
}

/** Must match a callback URL registered on the app client, exactly. */
function redirectUri(): string {
  return `${window.location.origin}/`;
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** Random, URL-safe token. */
function randomToken(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return base64Url(buffer);
}

/**
 * RFC 7636 `S256` challenge. PKCE keeps an intercepted authorization code
 * unusable, because the verifier stays in this tab's session storage.
 */
async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  return base64Url(new Uint8Array(digest));
}

/**
 * The hosted-UI authorize URL. Exported so the tests can verify the request
 * without navigating jsdom away from the app.
 */
export async function organizationSignInUrl(): Promise<string> {
  const config = hostedConfig();
  if (!config) {
    throw new Error(
      "Organization sign-in is not configured for this workspace.",
    );
  }
  const state = randomToken(16);
  const verifier = randomToken(32);
  sessionStorage.setItem(STATE_KEY, state);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  const query = new URLSearchParams({
    identity_provider: "Google",
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: redirectUri(),
    scope: "openid email profile",
    state,
    code_challenge: await pkceChallenge(verifier),
    code_challenge_method: "S256",
  });
  return `${config.domain}/oauth2/authorize?${query.toString()}`;
}

/** Starts the round trip; the browser leaves the app here. */
export async function beginOrganizationSignIn(): Promise<void> {
  window.location.assign(await organizationSignInUrl());
}

/** True when the address bar carries a Cognito authorization response. */
export function isOrganizationSignInReturn(): boolean {
  const query = new URLSearchParams(window.location.search);
  return query.has("code") || query.has("error");
}

/**
 * Reads and removes the authorization response. Clearing it keeps a used code
 * out of the address bar, so reloading or sharing the URL cannot replay it.
 */
function takeResponse(): URLSearchParams {
  const query = new URLSearchParams(window.location.search);
  window.history.replaceState(
    {},
    "",
    `${window.location.pathname}${window.location.hash}`,
  );
  return query;
}

/**
 * Exchanges the authorization code for an ID token. The token is verified by
 * the backend before any session exists; this module never trusts it.
 */
export async function completeOrganizationSignIn(): Promise<string | null> {
  if (!isOrganizationSignInReturn()) return null;
  const query = takeResponse();
  if (query.has("error")) {
    throw new Error(
      query.get("error") === "access_denied"
        ? "Organization sign-in was cancelled."
        : "Organization sign-in failed. Try again.",
    );
  }

  const code = query.get("code");
  if (!code) return null;
  const expected = sessionStorage.getItem(STATE_KEY) || "";
  const verifier = sessionStorage.getItem(VERIFIER_KEY) || "";
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);
  if (!expected || !verifier || query.get("state") !== expected) {
    throw new Error("This sign-in link is no longer valid. Start again.");
  }

  const config = hostedConfig();
  if (!config) {
    throw new Error(
      "Organization sign-in is not configured for this workspace.",
    );
  }
  const response = await fetch(`${config.domain}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: config.clientId,
      code,
      redirect_uri: redirectUri(),
      code_verifier: verifier,
    }),
  });
  if (!response.ok) {
    throw new Error("Organization sign-in could not be completed. Try again.");
  }
  const payload: unknown = await response.json().catch(() => null);
  const token =
    payload && typeof payload === "object"
      ? (payload as { id_token?: unknown }).id_token
      : undefined;
  if (typeof token !== "string" || !token) {
    throw new Error("Cognito did not return an identity token.");
  }
  return token;
}
