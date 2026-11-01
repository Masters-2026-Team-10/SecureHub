import { useState } from "react";
import { Building2 } from "lucide-react";
import { authenticationApi } from "../api/endpoints/authentication";
import { errorMessage } from "./LoginFields";

/**
 * Organization sign-in: Cognito's hosted UI with Google as the identity
 * provider. It is a full-page redirect, so the busy state lasts until the
 * browser leaves this page.
 */
export function OrganizationSignIn({ disabled }: { disabled: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const start = async () => {
    setBusy(true);
    setError("");
    try {
      await authenticationApi.organizationSignIn();
    } catch (problem: unknown) {
      setError(
        errorMessage(problem, "Organization sign-in could not be started."),
      );
      setBusy(false);
    }
  };
  return (
    <div className="login-sso">
      <button
        type="button"
        className="secondary login-sso-button"
        onClick={start}
        disabled={disabled || busy}
      >
        <Building2 size={16} aria-hidden="true" />
        {busy ? "Redirecting…" : "Continue with your organization"}
      </button>
      {error && (
        <div className="alert danger" role="alert">
          {error}
        </div>
      )}
      <div className="login-divider">or</div>
    </div>
  );
}
