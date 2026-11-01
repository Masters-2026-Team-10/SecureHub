import React, { useState } from "react";
import { Mail } from "lucide-react";
import { authenticationApi } from "../api/endpoints/authentication";
import type { SignInResult } from "../api/schemas";
import { PasswordInput, errorMessage } from "./LoginFields";
import { OrganizationSignIn } from "./OrganizationSignIn";
import { StepHeading } from "./StepHeading";

export function SignInForm({
  initialEmail,
  enabled,
  provider,
  passwordReset,
  signUp,
  organization,
  notice,
  noticeTone,
  focusOnMount,
  onResult,
  onForgotPassword,
  onCreateAccount,
}: {
  initialEmail: string;
  enabled: boolean;
  provider: string;
  passwordReset: boolean;
  signUp: boolean;
  /** Cognito workspace with Google sign-in enabled. */
  organization: boolean;
  notice: string;
  /** Success styling for a completed reset, danger for a failed SSO return. */
  noticeTone: "success" | "danger";
  focusOnMount: boolean;
  onResult: (result: SignInResult, email: string) => void;
  onForgotPassword: (email: string) => void;
  onCreateAccount: () => void;
}) {
  const [email, setEmail] = useState(initialEmail),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      onResult(await authenticationApi.login(email, password), email);
    } catch (problem: unknown) {
      setError(errorMessage(problem, "Sign in failed. Please try again."));
      setBusy(false);
    }
  };
  return (
    <>
      <StepHeading
        title="Sign in"
        description="Use the account your workspace owner granted."
        focusOnMount={focusOnMount}
      />
      {!enabled && (
        <div className="alert info" role="status">
          This workspace uses {provider} authentication. Email and password
          sign-in is unavailable here.
        </div>
      )}
      {notice && (
        <div
          className={`alert ${noticeTone}`}
          role={noticeTone === "danger" ? "alert" : "status"}
        >
          {notice}
        </div>
      )}
      {organization && <OrganizationSignIn disabled={busy || !enabled} />}
      <form onSubmit={submit} aria-busy={busy}>
        <label>
          Email address
          <div className="login-field">
            <Mail className="login-field-icon" size={16} aria-hidden="true" />
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@company.com"
              required
              disabled={busy}
            />
          </div>
        </label>
        <div className="login-password">
          <PasswordInput
            label="Password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            disabled={busy}
          />
          {passwordReset && (
            <button
              type="button"
              className="linkbutton login-forgot"
              onClick={() => onForgotPassword(email)}
              disabled={busy}
            >
              Forgot password?
            </button>
          )}
        </div>
        {error && (
          <div className="alert danger" role="alert">
            {error}
          </div>
        )}
        <button
          className="primary login-submit"
          type="submit"
          disabled={busy || !enabled}
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
        {busy && (
          <div
            className="login-progress"
            role="status"
            aria-live="polite"
            aria-label="Opening your security workspace"
          >
            Opening your security workspace…
          </div>
        )}
        {signUp && (
          <div className="login-links">
            <button
              type="button"
              className="linkbutton"
              onClick={onCreateAccount}
              disabled={busy}
            >
              New to SecureHub? Create an account
            </button>
          </div>
        )}
      </form>
    </>
  );
}
