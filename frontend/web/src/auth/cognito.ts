import type { ChallengeAnswer } from "../api/endpoints/authentication";
import type {
  AuthMfaType,
  AuthChallengeName,
  SignInResult,
  SignUpResult,
} from "../api/schemas";
import type { LoginSession } from "../types/domain";

let configuredKey = "";
let tokenStorageConfigured = false;
const cognitoTokens = new Map<string, string>();

const memoryTokenStorage = {
  setItem: async (key: string, value: string) => {
    cognitoTokens.set(key, value);
  },
  getItem: async (key: string) => cognitoTokens.get(key) ?? null,
  removeItem: async (key: string) => {
    cognitoTokens.delete(key);
  },
  clear: async () => {
    cognitoTokens.clear();
  },
};

/**
 * The root .env names are the shared backend source; VITE_ wins if both exist.
 * Exported for the hosted-UI (organization) flow, which runs in its own chunk.
 */
export function cognitoPoolConfig(): {
  userPoolId: string;
  userPoolClientId: string;
} | null {
  if (
    import.meta.env.MODE === "test" &&
    import.meta.env.VITE_COGNITO_FORCE_TEST !== "true"
  ) {
    return null;
  }
  const provider = (
    import.meta.env.VITE_AUTH_PROVIDER ||
    import.meta.env.AUTH_PROVIDER ||
    ""
  )
    .trim()
    .toLowerCase();
  // Older builds only configured the pool IDs. Treat those as Cognito unless
  // the build explicitly selects database or another provider.
  if (provider && provider !== "cognito") return null;
  const userPoolId = (
    import.meta.env.VITE_COGNITO_USER_POOL_ID ||
    import.meta.env.COGNITO_USER_POOL_ID ||
    ""
  ).trim();
  const userPoolClientId = (
    import.meta.env.VITE_COGNITO_USER_POOL_CLIENT_ID ||
    import.meta.env.COGNITO_USER_POOL_CLIENT_ID ||
    ""
  ).trim();
  if (!userPoolId || !userPoolClientId) return null;
  return { userPoolId, userPoolClientId };
}

export function isCognitoEnabled(): boolean {
  return cognitoPoolConfig() !== null;
}

/**
 * Organization (Google) sign-in is opt-in: a pool without the Google identity
 * provider must not show a button that cannot work.
 */
export function isOrganizationSignInEnabled(): boolean {
  return (
    isCognitoEnabled() &&
    (import.meta.env.VITE_COGNITO_GOOGLE_LOGIN || "").trim().toLowerCase() ===
      "true"
  );
}

/**
 * Self sign-up is opt-in: workspaces stay invite-only unless
 * VITE_COGNITO_SIGNUP explicitly enables account creation. The flag belongs in
 * the root .env, which Vite and Docker Compose both read.
 */
export function isCognitoSignUpEnabled(): boolean {
  return (
    isCognitoEnabled() &&
    (import.meta.env.VITE_COGNITO_SIGNUP || "").trim().toLowerCase() === "true"
  );
}

async function ensureConfigured() {
  const cfg = cognitoPoolConfig();
  if (!cfg) {
    throw new Error("Cognito user pool is not configured.");
  }
  const key = `${cfg.userPoolId}:${cfg.userPoolClientId}`;
  const sdk = await import("./cognitoSdk");
  if (!tokenStorageConfigured) {
    sdk.cognitoUserPoolsTokenProvider.setKeyValueStorage(memoryTokenStorage);
    tokenStorageConfigured = true;
  }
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

function mapStepToChallenge(
  step?: {
    signInStep?: string;
    codeDeliveryDetails?: { destination?: string };
    allowedMFATypes?: AuthMfaType[];
    totpSetupDetails?: {
      getSetupUri: (
        appName: string,
        userName?: string,
      ) => { toString(): string };
    };
  },
  username = "",
): {
  name: AuthChallengeName;
  destination?: string;
  setupUri?: string;
  allowedMfaTypes?: AuthMfaType[];
} {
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
  if (signInStep === "CONTINUE_SIGN_IN_WITH_MFA_SELECTION") {
    return { name: "MFA_SELECTION", allowedMfaTypes: step?.allowedMFATypes };
  }
  if (signInStep === "CONTINUE_SIGN_IN_WITH_MFA_SETUP_SELECTION") {
    return {
      name: "MFA_SETUP_SELECTION",
      allowedMfaTypes: step?.allowedMFATypes,
    };
  }
  if (signInStep === "CONTINUE_SIGN_IN_WITH_TOTP_SETUP") {
    return {
      name: "MFA_SETUP",
      setupUri: step?.totpSetupDetails
        ? step.totpSetupDetails.getSetupUri("SecureHub", username).toString()
        : undefined,
    };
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
    challenge: mapStepToChallenge(result.nextStep, email.trim()),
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

export async function cognitoIdToken(): Promise<string | null> {
  if (!isCognitoEnabled()) return null;
  try {
    const auth = await ensureConfigured();
    const session = await auth.fetchAuthSession();
    return session.tokens?.idToken?.toString() ?? null;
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

export async function cognitoSignOut(): Promise<void> {
  const auth = await ensureConfigured();
  try {
    await auth.signOut();
  } finally {
    await memoryTokenStorage.clear();
  }
}

/** Honest sign-up copy: known Cognito failures, else the caller's fallback. */
function signUpError(problem: unknown, fallback: string): Error {
  if (problem instanceof Error) {
    if (problem.name === "UsernameExistsException")
      return new Error(
        "An account with this email already exists. Sign in instead.",
      );
    if (problem.name === "CodeMismatchException")
      return new Error("That code does not match. Check it and try again.");
    if (problem.name === "ExpiredCodeException")
      return new Error("That code has expired. Send a new one and try again.");
    if (problem.message) return problem;
  }
  return new Error(fallback);
}

export async function cognitoSignUp(
  email: string,
  password: string,
  name = "",
): Promise<SignUpResult> {
  const auth = await ensureConfigured();
  const trimmed = email.trim();
  const displayName = name.trim();
  try {
    const result = await auth.signUp({
      username: trimmed,
      password,
      options: {
        userAttributes: {
          email: trimmed,
          ...(displayName ? { name: displayName } : {}),
        },
      },
    });
    if (result.isSignUpComplete) {
      return await cognitoSignIn(trimmed, password);
    }
    const step = result.nextStep;
    return {
      kind: "confirmation",
      destination:
        "codeDeliveryDetails" in step
          ? step.codeDeliveryDetails?.destination
          : undefined,
    };
  } catch (problem: unknown) {
    throw signUpError(problem, "Account creation failed. Please try again.");
  }
}

export async function cognitoConfirmSignUp(
  email: string,
  code: string,
  password: string,
): Promise<SignInResult> {
  const auth = await ensureConfigured();
  try {
    await auth.confirmSignUp({
      username: email.trim(),
      confirmationCode: code.trim(),
    });
  } catch (problem: unknown) {
    throw signUpError(problem, "Confirmation failed. Please try again.");
  }
  return cognitoSignIn(email, password);
}

export async function cognitoResendSignUpCode(email: string): Promise<void> {
  const auth = await ensureConfigured();
  try {
    await auth.resendSignUpCode({ username: email.trim() });
  } catch (problem: unknown) {
    throw signUpError(problem, "The code could not be sent. Please try again.");
  }
}
