import type { ChallengeAnswer } from "../api/endpoints/authentication";
import type { AuthChallengeName, SignInResult } from "../api/schemas";
import type { LoginSession, SessionUser } from "../types/domain";

let configuredKey = "";

function poolConfig(): { userPoolId: string; userPoolClientId: string } | null {
  if (
    import.meta.env.MODE === "test" &&
    import.meta.env.VITE_COGNITO_FORCE_TEST !== "true"
  ) {
    return null;
  }
  const userPoolId = (import.meta.env.VITE_COGNITO_USER_POOL_ID ?? "").trim();
  const userPoolClientId = (
    import.meta.env.VITE_COGNITO_USER_POOL_CLIENT_ID ?? ""
  ).trim();
  if (!userPoolId || !userPoolClientId) return null;
  return { userPoolId, userPoolClientId };
}

export function isCognitoEnabled(): boolean {
  return poolConfig() !== null;
}

async function ensureConfigured() {
  const cfg = poolConfig();
  if (!cfg) {
    throw new Error("Cognito user pool is not configured.");
  }
  const key = `${cfg.userPoolId}:${cfg.userPoolClientId}`;
  const sdk = await import("./cognitoSdk");
  if (configuredKey !== key) {
    sdk.Amplify.configure({
      Auth: {
        Cognito: {
          userPoolId: cfg.userPoolId,
          userPoolClientId: cfg.userPoolClientId,
        },
      },
    });
    configuredKey = key;
  }
  return sdk;
}

async function buildSession(fallbackEmail = ""): Promise<LoginSession> {
  const auth = await ensureConfigured();
  const [user, session] = await Promise.all([
    auth.getCurrentUser(),
    auth.fetchAuthSession(),
  ]);
  const payload = session.tokens?.idToken?.payload ?? {};
  const email =
    (typeof payload.email === "string" && payload.email) ||
    user.signInDetails?.loginId ||
    fallbackEmail ||
    user.username;
  const displayName =
    (typeof payload.name === "string" && payload.name) ||
    (typeof payload.given_name === "string" && payload.given_name) ||
    email;
  const exp = payload.exp ?? session.tokens?.accessToken?.payload.exp;
  const expiresAt =
    typeof exp === "number"
      ? new Date(exp * 1000).toISOString()
      : new Date(Date.now() + 3600_000).toISOString();

  return {
    user: {
      id: user.userId || email,
      email,
      displayName,
      provider: "cognito",
    },
    expiresAt,
  };
}

function mapStepToChallenge(step?: {
  signInStep?: string;
  codeDeliveryDetails?: { destination?: string };
}): { name: AuthChallengeName; destination?: string } {
  const signInStep = step?.signInStep;
  const destination = step?.codeDeliveryDetails?.destination;
  if (signInStep === "CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED") {
    return { name: "NEW_PASSWORD_REQUIRED" };
  }
  if (signInStep === "CONFIRM_SIGN_IN_WITH_TOTP_CODE") {
    return { name: "SOFTWARE_TOKEN_MFA", destination };
  }
  if (signInStep === "CONFIRM_SIGN_IN_WITH_SMS_CODE") {
    return { name: "SMS_MFA", destination };
  }
  if (signInStep === "CONFIRM_SIGN_IN_WITH_EMAIL_CODE") {
    return { name: "EMAIL_OTP", destination };
  }
  if (
    signInStep === "CONTINUE_SIGN_IN_WITH_TOTP_SETUP" ||
    signInStep === "CONTINUE_SIGN_IN_WITH_MFA_SELECTION"
  ) {
    return { name: "MFA_SETUP" };
  }
  throw new Error(
    `Unsupported authentication step: ${signInStep ?? "unknown"}`,
  );
}

export async function cognitoSignIn(
  email: string,
  password: string,
): Promise<SignInResult> {
  const auth = await ensureConfigured();
  let result;
  try {
    result = await auth.signIn({ username: email.trim(), password });
  } catch (err: unknown) {
    if (
      err instanceof Error &&
      err.name === "UserAlreadyAuthenticatedException"
    ) {
      await auth.signOut();
      result = await auth.signIn({ username: email.trim(), password });
    } else {
      throw err;
    }
  }
  if (result.isSignedIn) {
    return { kind: "session", session: await buildSession(email.trim()) };
  }
  return {
    kind: "challenge",
    challenge: mapStepToChallenge(result.nextStep),
  };
}

export async function cognitoRespondToChallenge(
  answer: ChallengeAnswer,
): Promise<SignInResult> {
  const auth = await ensureConfigured();
  const challengeResponse =
    answer.challenge === "NEW_PASSWORD_REQUIRED"
      ? answer.newPassword
      : answer.code;
  const result = await auth.confirmSignIn({ challengeResponse });
  if (result.isSignedIn) {
    return { kind: "session", session: await buildSession() };
  }
  return {
    kind: "challenge",
    challenge: mapStepToChallenge(result.nextStep),
  };
}

export async function cognitoCurrentUser(): Promise<SessionUser> {
  const session = await buildSession();
  return session.user;
}

export async function cognitoAccessToken(): Promise<string | null> {
  if (!isCognitoEnabled()) return null;
  try {
    const auth = await ensureConfigured();
    const session = await auth.fetchAuthSession();
    return (
      session.tokens?.idToken?.toString() ??
      session.tokens?.accessToken?.toString() ??
      null
    );
  } catch {
    return null;
  }
}

export async function cognitoRequestPasswordReset(
  email: string,
): Promise<void> {
  const auth = await ensureConfigured();
  await auth.resetPassword({ username: email.trim() });
}

export async function cognitoConfirmPasswordReset(
  email: string,
  code: string,
  newPassword: string,
): Promise<void> {
  const auth = await ensureConfigured();
  await auth.confirmResetPassword({
    username: email.trim(),
    confirmationCode: code.trim(),
    newPassword,
  });
}

export async function cognitoChangePassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const auth = await ensureConfigured();
  await auth.updatePassword({ oldPassword: currentPassword, newPassword });
}

export async function cognitoSignOut(): Promise<void> {
  const auth = await ensureConfigured();
  await auth.signOut();
}
