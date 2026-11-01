import { useEffect, useState } from "react";
import type { LoginSession } from "../types/domain";
import {
  authenticationApi,
  type AuthenticationConfig,
} from "../api/endpoints/authentication";
import type {
  AuthChallengeName,
  AuthMfaType,
  SignInResult,
} from "../api/schemas";
import { BrandLogo } from "../components/BrandLogo";
import { ChallengeForm } from "./ChallengeForm";
import { LoginStory } from "./LoginStory";
import { PasswordResetForm } from "./PasswordResetForm";
import { SignInForm } from "./SignInForm";
import { SignUpForm } from "./SignUpForm";
import { isCognitoEnabled, isOrganizationSignInEnabled } from "./cognito";

/** Providers that accept an email and password on this page. */
const PASSWORD_PROVIDERS = new Set(["database", "cognito"]);

type NoticeTone = "success" | "danger";

type Step =
  | {
      name: "sign-in";
      notice: string;
      noticeTone: NoticeTone;
      returning: boolean;
    }
  | {
      name: "challenge";
      challenge: AuthChallengeName;
      destination?: string;
      setupUri?: string;
      allowedMfaTypes?: AuthMfaType[];
    }
  | { name: "reset" }
  | { name: "sign-up" };

const FIRST_STEP: Step = {
  name: "sign-in",
  notice: "",
  noticeTone: "success",
  returning: false,
};

export function LoginPage({
  onLogin,
  notice = "",
}: {
  onLogin: (session: LoginSession) => void;
  /** A failed organization sign-in, shown once on the first step. */
  notice?: string;
}) {
  const [config, setConfig] = useState<AuthenticationConfig>({
      provider: "database",
    }),
    [configError, setConfigError] = useState(""),
    [email, setEmail] = useState(""),
    [step, setStep] = useState<Step>(
      notice
        ? { name: "sign-in", notice, noticeTone: "danger", returning: false }
        : FIRST_STEP,
    );
  useEffect(() => {
    authenticationApi
      .configuration()
      .then(setConfig)
      .catch(() => setConfigError("Authentication service is unavailable."));
  }, []);

  const passwordReset = config.passwordReset === true;
  const cognitoConfigured =
    isCognitoEnabled() || import.meta.env.MODE === "test";
  const providerMatches =
    import.meta.env.MODE === "test" ||
    (config.provider === "cognito") === isCognitoEnabled();
  // Organization (Google) sign-in only for a Cognito workspace that enabled it.
  const organizationSignIn =
    config.provider === "cognito" &&
    providerMatches &&
    isOrganizationSignInEnabled();
  const unavailable = [
    !organizationSignIn && "Single sign-on is not available in this workspace.",
    !passwordReset && "Password reset is not available in this workspace.",
  ]
    .filter(Boolean)
    .join(" ");
  const signInEnabled =
    PASSWORD_PROVIDERS.has(config.provider) &&
    providerMatches &&
    (config.provider !== "cognito" || cognitoConfigured);
  const backToSignIn = (notice = "") =>
    setStep({
      name: "sign-in",
      notice,
      noticeTone: "success",
      returning: true,
    });
  const handleResult = (result: SignInResult) => {
    if (result.kind === "session") onLogin(result.session);
    else
      setStep({
        name: "challenge",
        challenge: result.challenge.name,
        destination: result.challenge.destination,
        setupUri: result.challenge.setupUri,
        allowedMfaTypes: result.challenge.allowedMfaTypes,
      });
  };

  return (
    <div className="login">
      <LoginStory />
      <main className="login-main">
        <div className="login-card">
          <div className="login-brand">
            <BrandLogo variant="lockup" height={56} />
          </div>
          {configError && (
            <div className="alert danger" role="alert">
              {configError}
            </div>
          )}
          {step.name === "sign-in" && (
            <SignInForm
              initialEmail={email}
              enabled={signInEnabled}
              provider={config.provider}
              passwordReset={passwordReset}
              signUp={config.signUp === true}
              organization={organizationSignIn}
              notice={step.notice}
              noticeTone={step.noticeTone}
              focusOnMount={step.returning}
              onResult={(result, signedInEmail) => {
                setEmail(signedInEmail);
                handleResult(result);
              }}
              onForgotPassword={(typedEmail) => {
                setEmail(typedEmail);
                setStep({ name: "reset" });
              }}
              onCreateAccount={() => setStep({ name: "sign-up" })}
            />
          )}
          {config.provider === "cognito" && !cognitoConfigured && (
            <div className="alert info" role="status">
              Cognito is selected, but the user pool is not configured. Set
              COGNITO_USER_POOL_ID and COGNITO_USER_POOL_CLIENT_ID in the root
              .env, then restart Vite or rebuild the web app.
            </div>
          )}
          {config.provider !== "cognito" && isCognitoEnabled() && (
            <div className="alert info" role="status">
              The web app is set to Cognito, but the backend is still using
              database login. Set AUTH_PROVIDER=cognito in the root .env, then
              restart Vite and the backend (or rebuild the web image).
            </div>
          )}
          {step.name === "challenge" && (
            <ChallengeForm
              challenge={step.challenge}
              destination={step.destination}
              setupUri={step.setupUri}
              allowedMfaTypes={step.allowedMfaTypes}
              onResult={handleResult}
              onCancel={() => backToSignIn()}
            />
          )}
          {step.name === "reset" && (
            <PasswordResetForm
              initialEmail={email}
              onDone={(resetEmail) => {
                setEmail(resetEmail);
                backToSignIn(
                  "Password updated. Sign in with your new password.",
                );
              }}
              onCancel={() => backToSignIn()}
            />
          )}
          {step.name === "sign-up" && (
            <SignUpForm
              initialEmail={email}
              onResult={handleResult}
              onCancel={() => backToSignIn()}
            />
          )}
          <p className="login-help">
            Need access? Contact your SecureHub workspace owner. {unavailable}
          </p>
        </div>
      </main>
    </div>
  );
}
