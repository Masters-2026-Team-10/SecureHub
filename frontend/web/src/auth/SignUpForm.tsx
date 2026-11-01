import React, { useState } from "react";
import { Mail, User } from "lucide-react";
import { authenticationApi } from "../api/endpoints/authentication";
import type { SignInResult, SignUpResult } from "../api/schemas";
import { CodeInput, PasswordInput, errorMessage } from "./LoginFields";
import { StepHeading } from "./StepHeading";

export function SignUpForm({
  initialEmail,
  onResult,
  onCancel,
}: {
  initialEmail: string;
  onResult: (result: SignInResult) => void;
  onCancel: () => void;
}) {
  const [phase, setPhase] = useState<"create" | "confirm">("create"),
    [name, setName] = useState(""),
    [email, setEmail] = useState(initialEmail),
    [password, setPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState(""),
    [code, setCode] = useState(""),
    [destination, setDestination] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");

  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (problem: unknown) {
      setError(errorMessage(problem, fallback));
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (phase === "create") {
      if (password !== confirmPassword) {
        setError("The passwords do not match.");
        return;
      }
      void run(async () => {
        const result: SignUpResult = await authenticationApi.signUp(
          email,
          password,
          name,
        );
        if (result.kind === "confirmation") {
          setDestination(result.destination ?? "");
          setPhase("confirm");
        } else {
          onResult(result);
        }
      }, "Account creation failed. Please try again.");
      return;
    }
    void run(async () => {
      onResult(await authenticationApi.confirmSignUp(email, code, password));
    }, "Confirmation failed. Please try again.");
  };
  const resend = () =>
    run(async () => {
      await authenticationApi.resendSignUpCode(email);
      setNotice("A new code is on its way.");
    }, "The code could not be sent. Please try again.");

  return (
    <>
      {phase === "create" ? (
        <StepHeading
          key="create"
          title="Create your account"
          description="We'll send a verification code to your email."
        />
      ) : (
        <StepHeading
          key="confirm"
          title="Confirm your email"
          description={`Enter the code we sent to ${destination || "your email"}.`}
        />
      )}
      <form onSubmit={submit} aria-busy={busy}>
        {phase === "create" ? (
          <>
            <label>
              Full name
              <div className="login-field">
                <User
                  className="login-field-icon"
                  size={16}
                  aria-hidden="true"
                />
                <input
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Your name"
                  required
                  disabled={busy}
                />
              </div>
            </label>
            <label>
              Email address
              <div className="login-field">
                <Mail
                  className="login-field-icon"
                  size={16}
                  aria-hidden="true"
                />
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
            <PasswordInput
              label="Password"
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              disabled={busy}
            />
            <PasswordInput
              label="Confirm password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              autoComplete="new-password"
              placeholder="Repeat your password"
              disabled={busy}
            />
          </>
        ) : (
          <CodeInput value={code} onChange={setCode} disabled={busy} />
        )}
        {notice && (
          <div className="alert success" role="status">
            {notice}
          </div>
        )}
        {error && (
          <div className="alert danger" role="alert">
            {error}
          </div>
        )}
        <button className="primary login-submit" type="submit" disabled={busy}>
          {busy
            ? "Please wait…"
            : phase === "create"
              ? "Create account"
              : "Confirm and sign in"}
        </button>
        <div className="login-links">
          <button
            type="button"
            className="linkbutton"
            onClick={onCancel}
            disabled={busy}
          >
            Back to sign in
          </button>
          {phase === "confirm" && (
            <button
              type="button"
              className="linkbutton"
              onClick={resend}
              disabled={busy}
            >
              Send a new code
            </button>
          )}
        </div>
      </form>
    </>
  );
}
