import React, { useState } from "react";
import { Mail } from "lucide-react";
import { authenticationApi } from "../api/endpoints/authentication";
import type { SignInResult } from "../api/schemas";
import type { LoginResult } from "../api/endpoints/cognitoAuthentication";
import { cognitoEnabled, loadCognitoApi } from "../config/cognito";
import { PasswordInput, errorMessage } from "./LoginFields";
import { StepHeading } from "./StepHeading";

export function SignInForm({
  initialEmail,
  enabled,
  provider,
  passwordReset,
  notice,
  focusOnMount,
  onResult,
  onCognitoResult,
  onForgotPassword,
}: {
  initialEmail: string;
  enabled: boolean;
  provider: string;
  passwordReset: boolean;
  notice: string;
  focusOnMount: boolean;
  onResult: (result: SignInResult, email: string) => void;
  onCognitoResult?: (result: LoginResult) => void;
  onForgotPassword: (email: string) => void;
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
      if (cognitoEnabled && onCognitoResult)
        onCognitoResult(await (await loadCognitoApi()).login(email, password));
      else onResult(await authenticationApi.login(email, password), email);
    } catch (problem: unknown) {
      setError(errorMessage(problem, "Sign in failed. Please try again."));
      setBusy(false);
    }
  };
  return (
    <>
      <StepHeading
        title="Sign in"
        description={
          cognitoEnabled
            ? "Use your SecureHub account email and password."
            : "Use the account your workspace owner granted."
        }
        focusOnMount={focusOnMount}
      />
      <form onSubmit={submit} aria-busy={busy}>
        {!enabled && (
          <div className="alert info" role="status">
            This workspace uses {provider} authentication. Email and password
            sign-in is unavailable here.
          </div>
        )}
        {notice && (
          <div className="alert success" role="status">
            {notice}
          </div>
        )}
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
      </form>
    </>
  );
}
