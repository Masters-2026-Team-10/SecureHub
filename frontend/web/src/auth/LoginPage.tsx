import React, { useEffect, useState } from "react";
import type { LoginSession } from "../types/domain";
import { authenticationApi } from "../api/endpoints/authentication";

export function LoginPage({
  onLogin,
}: {
  onLogin: (session: LoginSession) => void;
}) {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [provider, setProvider] = useState("database"),
    [showPassword, setShowPassword] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    authenticationApi
      .configuration()
      .then((configuration) => setProvider(configuration.provider))
      .catch(() => setError("Authentication service is unavailable."));
  }, []);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      onLogin(await authenticationApi.login(email, password));
    } catch (problem: unknown) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Sign in failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="login">
      <aside className="login-story">
        <div className="login-brand">
          <div className="brandmark">
            <span />
          </div>
          <b>
            Secure<span>Hub</span>
          </b>
          <em>APPLICATION SECURITY</em>
        </div>
        <div className="login-copy">
          <span className="login-eyebrow">SECURITY OPERATIONS, UNIFIED</span>
          <h1>
            Protect every release.
            <br />
            <span>Move at enterprise speed.</span>
          </h1>
          <p>
            Bring source and website scanning, governed AI analysis, and
            remediation workflows into one trusted command center.
          </p>
          <div className="login-capabilities">
            <div>
              <i>⌁</i>
              <span>
                <b>Continuous assurance</b>
                <small>
                  Scheduled SAST, DAST, and extensible scanner workers
                </small>
              </span>
            </div>
            <div>
              <i>✦</i>
              <span>
                <b>Human-governed AI</b>
                <small>
                  Bounded context, redaction, budgets, and audit trails
                </small>
              </span>
            </div>
            <div>
              <i>✓</i>
              <span>
                <b>Evidence you can trust</b>
                <small>Project RBAC and traceable security decisions</small>
              </span>
            </div>
          </div>
        </div>
        <img
          className="login-visual"
          src="/securehub-security-hero.png"
          alt="SecureHub application security shield"
        />
        <small className="login-edition">
          SECUREHUB · LOCAL ENTERPRISE WORKSPACE
        </small>
      </aside>
      <main>
        <div className="login-card">
          <div className="login-mobile-brand">
            <div className="brandmark">
              <span />
            </div>
            <b>
              Secure<span>Hub</span>
            </b>
          </div>
          <span className="login-kicker">SECURE WORKSPACE ACCESS</span>
          <h2>Welcome back</h2>
          <p>
            Sign in to monitor risk, review findings, and protect your
            applications.
          </p>
          <form onSubmit={submit} aria-busy={busy}>
            <div className="login-form-head">
              <span className="login-lock">⌾</span>
              <span>
                <b>Continue to your organisation</b>
                <small>Use your authorised company account</small>
              </span>
            </div>
            {provider !== "database" && (
              <div className="alert info" role="status">
                This workspace uses {provider} authentication. Database sign-in
                is unavailable here.
              </div>
            )}
            <label>
              Email address
              <div className="login-input">
                <span>＠</span>
                <input
                  aria-label="Email address"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  required
                  disabled={busy}
                />
              </div>
            </label>
            <label>
              <span className="label-row">
                <span>Password</span>
                <small>Protected access</small>
              </span>
              <div className="login-input">
                <span>⌑</span>
                <input
                  aria-label="Password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                  minLength={8}
                  disabled={busy}
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword(!showPassword)}
                  disabled={busy}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </label>
            {error && (
              <div className="alert danger" role="alert">
                {error}
              </div>
            )}
            <button
              className="primary"
              type="submit"
              disabled={busy || provider !== "database"}
            >
              {busy ? (
                <>
                  <span className="button-loader" aria-hidden="true" />
                  Signing in…
                </>
              ) : (
                "Sign in →"
              )}
            </button>
            {busy && (
              <div
                className="login-progress"
                role="status"
                aria-live="polite"
                aria-label="Opening your security workspace"
              >
                <span className="login-progress-track" aria-hidden="true">
                  <span />
                </span>
                <span>Opening your security workspace…</span>
              </div>
            )}
            <div className="login-trust">
              <span>✓</span>
              <p>
                <b>Enterprise access controls</b>
                <small>
                  Authentication via {provider}. Permissions are enforced for
                  every project request.
                </small>
              </p>
            </div>
          </form>
          <p className="login-help">
            Need access? Contact your SecureHub workspace owner.
          </p>
        </div>
      </main>
    </div>
  );
}
