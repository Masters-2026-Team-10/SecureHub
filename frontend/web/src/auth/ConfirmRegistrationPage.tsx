import React, { useState } from "react";
import { cognitoAuthenticationApi } from "../api/endpoints/cognitoAuthentication";
import { AuthShell } from "./AuthShell";
import { CodeInput, errorMessage } from "./LoginFields";
import { StepHeading } from "./StepHeading";

export function ConfirmRegistrationPage({
  email,
  onConfirmed,
}: {
  email: string;
  onConfirmed: () => void;
}) {
  const [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await cognitoAuthenticationApi.confirmRegistration(email, code);
      onConfirmed();
    } catch (problem: unknown) {
      setError(errorMessage(problem, "Verification failed. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <StepHeading
        title="Check your email"
        description={`We sent a verification code to ${email}. Enter the code below to activate your SecureHub account.`}
      />
      <form onSubmit={submit} aria-busy={busy}>
        <CodeInput value={code} onChange={setCode} disabled={busy} />
        {error && (
          <div className="alert danger" role="alert">
            {error}
          </div>
        )}
        <button className="primary login-submit" type="submit" disabled={busy}>
          {busy ? "Verifying…" : "Verify account"}
        </button>
      </form>
    </AuthShell>
  );
}
