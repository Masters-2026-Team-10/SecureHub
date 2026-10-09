import { useState, type FormEvent } from "react";
import { authenticationApi } from "../api/endpoints/authentication";
import type { LoginSession } from "../types/domain";

interface MfaChallengePageProps {
  onComplete: (session: LoginSession) => void;
}

export function MfaChallengePage({
  onComplete,
}: MfaChallengePageProps) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (code.length !== 6) {
      setError("Please enter the 6-digit authenticator code.");
      return;
    }

    setBusy(true);
    setError("");

    try {
      const result = await authenticationApi.confirmTOTP(code);

      if (result.status !== "signedIn") {
        throw new Error("Authentication could not be completed.");
      }

      onComplete(result.session);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "The verification code is invalid. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-card">
        <h1>Two-factor authentication</h1>
        <p>
          Open your authenticator app and enter the 6-digit
          verification code for your SecureHub account.
        </p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="totp-code">Authenticator code</label>
          <input
            id="totp-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(event) => {
              setCode(event.target.value.replace(/\D/g, ""));
            }}
            placeholder="123456"
            required
          />

          {error && <p className="auth-error">{error}</p>}

          <button
            type="submit"
            disabled={busy || code.length !== 6}
          >
            {busy ? "Verifying..." : "Verify and continue"}
          </button>
        </form>
      </section>
    </main>
  );
}
