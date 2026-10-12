import React, { useState } from "react";
import { authenticationApi } from "../api/endpoints/authentication";

export function ConfirmRegistrationPage({
  email,
  onConfirmed,
}: {
  email: string;
  onConfirmed: () => void;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);

    try {
      await authenticationApi.confirmRegistration(email, code);
      onConfirmed();
    } catch (problem: unknown) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Verification failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <main>
        <div className="login-card">
          <span className="login-kicker">EMAIL VERIFICATION</span>

          <h2>Check your email</h2>

          <p>
            We sent a verification code to <strong>{email}</strong>. Enter the
            code below to activate your SecureHub account.
          </p>

          <form onSubmit={submit} aria-busy={busy}>
            <label>
              Verification code
              <div className="login-input">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Enter verification code"
                  required
                  disabled={busy}
                />
              </div>
            </label>

            {error && (
              <div className="alert danger" role="alert">
                {error}
              </div>
            )}

            <button className="primary" type="submit" disabled={busy}>
              {busy ? "Verifying…" : "Verify account →"}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
