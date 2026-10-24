export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`The API returned an invalid ${field}.`);
  }
  return value;
}

export function parseCurrentUser(value: unknown): {
  id: string;
  email: string;
  displayName: string;
  provider?: string;
} {
  if (!isRecord(value))
    throw new Error("The authentication service returned an invalid user.");
  return {
    id: requireString(value.id, "user ID"),
    email: requireString(value.email, "email address"),
    displayName: requireString(value.displayName, "display name"),
    provider: typeof value.provider === "string" ? value.provider : undefined,
  };
}

export const AUTH_CHALLENGE_NAMES = [
  "NEW_PASSWORD_REQUIRED",
  "SOFTWARE_TOKEN_MFA",
  "SMS_MFA",
  "EMAIL_OTP",
  "MFA_SETUP",
] as const;
export type AuthChallengeName = (typeof AUTH_CHALLENGE_NAMES)[number];

function isAuthChallengeName(value: unknown): value is AuthChallengeName {
  return AUTH_CHALLENGE_NAMES.some((name) => name === value);
}

export type SignInResult =
  | {
      kind: "session";
      session: {
        user: { id: string; email: string; displayName: string };
        expiresAt: string;
      };
    }
  | {
      kind: "challenge";
      challenge: { name: AuthChallengeName; destination?: string };
    };

// Sign-in either completes with a session or asks for one more step (Cognito
// challenge). The challenge session itself stays in an HttpOnly cookie.
export function parseSignInResult(value: unknown): SignInResult {
  if (!isRecord(value))
    throw new Error("The authentication service returned an invalid response.");
  if (value.challenge !== undefined) {
    if (!isAuthChallengeName(value.challenge))
      throw new Error("The authentication service asked for an unknown step.");
    return {
      kind: "challenge",
      challenge: {
        name: value.challenge,
        destination:
          typeof value.destination === "string" ? value.destination : undefined,
      },
    };
  }
  if (!isRecord(value.user))
    throw new Error("The authentication service returned an invalid user.");
  return {
    kind: "session",
    session: {
      user: {
        id: requireString(value.user.id, "user ID"),
        email: requireString(value.user.email, "email address"),
        displayName: requireString(value.user.displayName, "display name"),
      },
      expiresAt: requireString(value.expiresAt, "session expiry"),
    },
  };
}
