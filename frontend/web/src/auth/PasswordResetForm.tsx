import React, { useState } from "react";
import { Mail } from "lucide-react";
import { authenticationApi } from "../api/endpoints/authentication";
import { CodeInput, PasswordInput, errorMessage } from "./LoginFields";
import { StepHeading } from "./StepHeading";

export function PasswordResetForm({
  initialEmail,
  onDone,
  onCancel,
}: {
  initialEmail: string;
  onDone: (email: string) => void;
  onCancel: () => void;
}) {
  const [phase, setPhase] = useState<"request" | "confirm">("request"),
    [email, setEmail] = useState(initialEmail),
    [code, setCode] = useState(""),
    [newPassword, setNewPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");

  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (problem: unknown) {
      setError(errorMessage(problem, fallback));
    } finally {
      setBusy(false);
    }
  };
  const sendCode = () =>
    run(async () => {
      await authenticationApi.requestPasswordReset(email);
      setPhase("confirm");
    }, "The reset code could not be sent. Please try again.");
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (phase === "request") return void sendCode();
    if (newPassword !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    void run(async () => {
      await authenticationApi.confirmPasswordReset(email, code, newPassword);
      onDone(email);
    }, "Your password could not be reset. Please try again.");
  };

  return (
    <>
      {phase === "request" ? (
        <StepHeading
          key="request"
          title="Reset your password"
          description="Enter your work email and we will send you a verification code."
        />
      ) : (
        <StepHeading
          key="confirm"
          title="Choose a new password"
          description={`If an account exists for ${email}, a verification code is on its way.`}
        />
      )}
      <form onSubmit={submit} aria-busy={busy}>
        {phase === "request" ? (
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
        ) : (
          <>
            <CodeInput value={code} onChange={setCode} disabled={busy} />
            <PasswordInput
              label="New password"
              value={newPassword}
              onChange={setNewPassword}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              disabled={busy}
            />
            <PasswordInput
              label="Confirm new password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              autoComplete="new-password"
              placeholder="Repeat the new password"
              disabled={busy}
            />
          </>
        )}
        {error && (
          <div className="alert danger" role="alert">
            {error}
          </div>
        )}
        <button className="primary login-submit" type="submit" disabled={busy}>
          {busy
            ? "Please wait…"
            : phase === "request"
              ? "Send code"
              : "Reset password"}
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
              onClick={() => void sendCode()}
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
