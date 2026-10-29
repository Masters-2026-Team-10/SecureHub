import React, { lazy, Suspense, useState } from "react";
import { authenticationApi } from "../api/endpoints/authentication";
import type { SignInResult } from "../api/schemas";
import { CodeInput, errorMessage } from "./LoginFields";
import { StepHeading } from "./StepHeading";

const QRCodeSVG = lazy(() =>
  import("qrcode.react").then((module) => ({ default: module.QRCodeSVG })),
);

/** Manual setup key from the otpauth URI, for authenticator apps that cannot scan. */
function setupKey(setupUri: string): string {
  try {
    return new URL(setupUri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

export function TotpSetupForm({
  setupUri,
  onResult,
  onCancel,
}: {
  setupUri: string;
  onResult: (result: SignInResult) => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const key = setupKey(setupUri);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      onResult(
        await authenticationApi.respondToChallenge({
          challenge: "MFA_SETUP",
          code,
        }),
      );
    } catch (problem: unknown) {
      setError(errorMessage(problem, "Verification failed. Please try again."));
      setBusy(false);
    }
  };
  return (
    <>
      <StepHeading
        title="Set up multi-factor authentication"
        description="Scan the code with your authenticator app, then enter the code it shows."
      />
      <form onSubmit={submit} aria-busy={busy}>
        <div className="login-qr">
          <Suspense fallback={<span />}>
            <QRCodeSVG
              value={setupUri}
              size={180}
              title="Authenticator setup code"
            />
          </Suspense>
        </div>
        {key && (
          <p className="login-sub">
            Can't scan? Enter this setup key in your app:{" "}
            <code className="mono">{key}</code>
          </p>
        )}
        <CodeInput value={code} onChange={setCode} disabled={busy} />
        {error && (
          <div className="alert danger" role="alert">
            {error}
          </div>
        )}
        <button className="primary login-submit" type="submit" disabled={busy}>
          {busy ? "Verifying…" : "Verify and sign in"}
        </button>
        <p className="login-sub">
          If you lose your authenticator app, your workspace owner must reset
          multi-factor authentication before you can sign in again.
        </p>
        <div className="login-links">
          <button
            type="button"
            className="linkbutton"
            onClick={onCancel}
            disabled={busy}
          >
            Back to sign in
          </button>
        </div>
      </form>
    </>
  );
}
