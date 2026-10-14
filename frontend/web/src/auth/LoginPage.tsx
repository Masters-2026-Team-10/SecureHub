import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import type { LoginSession } from "../types/domain";
import {
  authenticationApi,
  type AuthenticationConfig,
} from "../api/endpoints/authentication";
import type { AuthChallengeName, SignInResult } from "../api/schemas";
import type { LoginResult } from "../api/endpoints/cognitoAuthentication";
import { BrandLogo } from "../components/BrandLogo";
import { cognitoEnabled } from "../config/cognito";
import { ChallengeForm } from "./ChallengeForm";
import { LoginStory } from "./LoginStory";
import { PasswordResetForm } from "./PasswordResetForm";
import { SignInForm } from "./SignInForm";

/** Providers that accept an email and password on this page. */
const PASSWORD_PROVIDERS = new Set(["database", "cognito"]);

type Step =
  | { name: "sign-in"; notice: string; returning: boolean }
  | { name: "challenge"; challenge: AuthChallengeName; destination?: string }
  | { name: "reset" };

const FIRST_STEP: Step = { name: "sign-in", notice: "", returning: false };

export function LoginPage({
  onLogin,
  onCognitoStep,
}: {
  onLogin: (session: LoginSession) => void;
  /** Cognito MFA setup or code entry, which App routes to its own page. */
  onCognitoStep?: (
    result: Exclude<LoginResult, { status: "signedIn" }>,
  ) => void;
}) {
  const [config, setConfig] = useState<AuthenticationConfig>({
      provider: cognitoEnabled ? "cognito" : "database",
    }),
    [configError, setConfigError] = useState(""),
    [email, setEmail] = useState(""),
    [step, setStep] = useState<Step>(FIRST_STEP);
  useEffect(() => {
    if (cognitoEnabled) return;
    authenticationApi
      .configuration()
      .then(setConfig)
      .catch(() => setConfigError("Authentication service is unavailable."));
  }, []);

  const passwordReset = config.passwordReset === true;
  const backToSignIn = (notice = "") =>
    setStep({ name: "sign-in", notice, returning: true });
  const handleResult = (result: SignInResult) => {
    if (result.kind === "session") onLogin(result.session);
    else
      setStep({
        name: "challenge",
        challenge: result.challenge.name,
        destination: result.challenge.destination,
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
              enabled={PASSWORD_PROVIDERS.has(config.provider)}
              provider={config.provider}
              passwordReset={passwordReset}
              notice={step.notice}
              focusOnMount={step.returning}
              onResult={(result, signedInEmail) => {
                setEmail(signedInEmail);
                handleResult(result);
              }}
              onCognitoResult={(result) => {
                if (result.status === "signedIn") onLogin(result.session);
                else onCognitoStep?.(result);
              }}
              onForgotPassword={(typedEmail) => {
                setEmail(typedEmail);
                setStep({ name: "reset" });
              }}
            />
          )}
          {step.name === "challenge" && (
            <ChallengeForm
              challenge={step.challenge}
              destination={step.destination}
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
          {cognitoEnabled ? (
            <CreateAccountHelp />
          ) : (
            <p className="login-help">
              Need access? Contact your SecureHub workspace owner.{" "}
              {passwordReset
                ? "Single sign-on is not available in this workspace."
                : "Single sign-on and password reset are not available in this workspace."}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}

/** Cognito only: self-service registration (PR #13). */
function CreateAccountHelp() {
  const navigate = useNavigate();
  return (
    <p className="login-help">
      Don't have an account?{" "}
      <button
        type="button"
        className="linkbutton"
        onClick={() => navigate("/register")}
      >
        Create one
      </button>
    </p>
  );
}
