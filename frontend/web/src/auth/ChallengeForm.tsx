import React, { useState } from "react";
import {
  authenticationApi,
  type ChallengeAnswer,
} from "../api/endpoints/authentication";
import type { AuthChallengeName, SignInResult } from "../api/schemas";
import { CodeInput, PasswordInput, errorMessage } from "./LoginFields";
import { StepHeading } from "./StepHeading";
import { TotpSetupForm } from "./TotpSetupForm";

function codeDescription(name: AuthChallengeName, destination?: string) {
  if (name === "SOFTWARE_TOKEN_MFA")
    return "Enter the code from your authenticator app.";
  const fallback = name === "SMS_MFA" ? "your phone" : "your email";
  return `Enter the code we sent to ${destination ?? fallback}.`;
}

export function ChallengeForm({
  challenge,
  destination,
  setupUri,
  onResult,
  onCancel,
}: {
  challenge: AuthChallengeName;
  destination?: string;
  setupUri?: string;
  onResult: (result: SignInResult) => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState(""),
    [newPassword, setNewPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const back = (
    <button
      type="button"
      className="linkbutton login-back"
      onClick={onCancel}
      disabled={busy}
    >
      Back to sign in
    </button>
  );

  if (challenge === "MFA_SETUP" && setupUri)
    return (
      <TotpSetupForm
        setupUri={setupUri}
        onResult={onResult}
        onCancel={onCancel}
      />
    );

  if (challenge === "MFA_SETUP")
    return (
      <>
        <StepHeading
          title="Set up multi-factor authentication"
          description="Your workspace needs multi-factor authentication with a method this page cannot set up yet. Contact your SecureHub workspace owner."
        />
        {back}
      </>
    );

  const newPasswordStep = challenge === "NEW_PASSWORD_REQUIRED";
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPasswordStep && newPassword !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    const answer: ChallengeAnswer = newPasswordStep
      ? { challenge, newPassword }
      : { challenge, code };
    setBusy(true);
    setError("");
    try {
      onResult(await authenticationApi.respondToChallenge(answer));
    } catch (problem: unknown) {
      setError(errorMessage(problem, "Verification failed. Please try again."));
      setBusy(false);
    }
  };
  return (
    <>
      <StepHeading
        title={newPasswordStep ? "Set a new password" : "Verify it's you"}
        description={
          newPasswordStep
            ? "Your account needs a new password before first use."
            : codeDescription(challenge, destination)
        }
      />
      <form onSubmit={submit} aria-busy={busy}>
        {newPasswordStep ? (
          <>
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
        ) : (
          <CodeInput value={code} onChange={setCode} disabled={busy} />
        )}
        {error && (
          <div className="alert danger" role="alert">
            {error}
          </div>
        )}
        <button className="primary login-submit" type="submit" disabled={busy}>
          {busy
            ? "Verifying…"
            : newPasswordStep
              ? "Set password and sign in"
              : "Verify and sign in"}
        </button>
        {back}
      </form>
    </>
  );
}
