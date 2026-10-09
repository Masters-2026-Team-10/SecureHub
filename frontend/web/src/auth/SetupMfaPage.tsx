import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { authenticationApi } from "../api/endpoints/authentication";
import type { LoginSession } from "../types/domain";

interface SetupMfaPageProps {
  setupUri: string;
  onComplete: (session: LoginSession) => void;
}

export function SetupMfaPage({
  setupUri,
  onComplete,
}: SetupMfaPageProps) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (code.length !== 6) {
      setError("Please enter the 6-digit code from your authenticator app.");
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
          : "The verification code is invalid.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-card">
        <h1>Set up authenticator</h1>

        <p>
          Scan this QR code using Google Authenticator, Microsoft
          Authenticator, or another compatible authenticator app.
        </p>

        <div className="mfa-qr">
          <QRCodeSVG value={setupUri} size={220} />
        </div>

        <p>
          After scanning the QR code, enter the 6-digit code shown in
          your authenticator app.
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
            onChange={(event) =>
              setCode(event.target.value.replace(/\D/g, ""))
            }
            placeholder="123456"
          />

          {error && <p className="auth-error">{error}</p>}

          <button type="submit" disabled={busy || code.length !== 6}>
            {busy ? "Verifying..." : "Verify and continue"}
          </button>
        </form>
      </section>
    </main>
  );
}