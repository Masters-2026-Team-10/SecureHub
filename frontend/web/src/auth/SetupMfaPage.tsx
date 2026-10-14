import { useState, type FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import { cognitoAuthenticationApi } from "../api/endpoints/cognitoAuthentication";
import type { LoginSession } from "../types/domain";
import { AuthShell } from "./AuthShell";
import { CodeInput, errorMessage } from "./LoginFields";
import { StepHeading } from "./StepHeading";

export function SetupMfaPage({
  setupUri,
  onComplete,
}: {
  setupUri: string;
  onComplete: (session: LoginSession) => void;
}) {
  const [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (code.length !== 6) {
      setError("Please enter the 6-digit code from your authenticator app.");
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
      setError(errorMessage(problem, "The verification code is invalid."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <StepHeading
        title="Set up authenticator"
        description="Scan this QR code using Google Authenticator, Microsoft Authenticator, or another compatible authenticator app, then enter the 6-digit code it shows."
      />
      <div className="mfa-qr">
        <QRCodeSVG
          value={setupUri}
          size={200}
          title="Authenticator setup QR code"
        />
      </div>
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
