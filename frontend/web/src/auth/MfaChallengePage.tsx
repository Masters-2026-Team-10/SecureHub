import { useState, type FormEvent } from "react";
import { cognitoAuthenticationApi } from "../api/endpoints/cognitoAuthentication";
import type { LoginSession } from "../types/domain";
import { AuthShell } from "./AuthShell";
import { CodeInput, errorMessage } from "./LoginFields";
import { StepHeading } from "./StepHeading";

export function MfaChallengePage({
  onComplete,
}: {
  onComplete: (session: LoginSession) => void;
}) {
  const [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (code.length !== 6) {
      setError("Please enter the 6-digit authenticator code.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await cognitoAuthenticationApi.confirmTOTP(code);
      if (result.status !== "signedIn")
        throw new Error("Authentication could not be completed.");
      onComplete(result.session);
    } catch (problem: unknown) {
      setError(
        errorMessage(
          problem,
          "The verification code is invalid. Please try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <StepHeading
        title="Two-factor authentication"
        description="Open your authenticator app and enter the 6-digit verification code for your SecureHub account."
      />
      <form onSubmit={handleSubmit} aria-busy={busy}>
        <CodeInput value={code} onChange={setCode} disabled={busy} />
        {error && (
          <div className="alert danger" role="alert">
            {error}
          </div>
        )}
        <button
          className="primary login-submit"
          type="submit"
          disabled={busy || code.length !== 6}
        >
          {busy ? "Verifying…" : "Verify and continue"}
        </button>
      </form>
    </AuthShell>
  );
}
