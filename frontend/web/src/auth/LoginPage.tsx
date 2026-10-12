import React, { useEffect, useState, type CSSProperties } from "react";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import type { LoginSession } from "../types/domain";
import { authenticationApi } from "../api/endpoints/authentication";
import { BrandLogo } from "../components/BrandLogo";
import iconDast from "../assets/icon-dast.webp";
import iconFindings from "../assets/icon-findings.webp";
import iconSast from "../assets/icon-sast.webp";
import loginStory from "../assets/login-story.webp";
import nodeFindings from "../assets/node-findings.webp";
import nodeOverview from "../assets/node-overview.webp";
import nodeScans from "../assets/node-scans.webp";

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
      <aside
        className="login-story"
        style={
          {
            "--login-story-image": `url(${loginStory})`,
          } as CSSProperties
        }
      >
        <div className="login-hero">
          <div className="login-copy">
            <h1 className="login-slogan">Unified Hub For Modern Security</h1>
            <ul className="login-capabilities">
              <li>
                <span className="login-capability-icon" aria-hidden="true">
                  <img src={iconSast} alt="" width={48} height={48} />
                </span>
                <b>Scan code</b>
              </li>
              <li>
                <span
                  className="login-capability-icon login-capability-icon-bright"
                  aria-hidden="true"
                >
                  <img src={iconDast} alt="" width={48} height={48} />
                </span>
                <b>Test web applications</b>
              </li>
              <li>
                <span
                  className="login-capability-icon login-capability-icon-bright"
                  aria-hidden="true"
                >
                  <img src={iconFindings} alt="" width={48} height={48} />
                </span>
                <b>Review findings</b>
              </li>
            </ul>
            <ol className="login-journey" aria-label="Typical SecureHub path">
              <li>
                <span className="login-journey-node" aria-hidden="true">
                  <img src={nodeOverview} alt="" width={44} height={44} />
                </span>
                Overview
              </li>
              <li>
                <span className="login-journey-node" aria-hidden="true">
                  <img src={nodeScans} alt="" width={44} height={44} />
                </span>
                Scans
              </li>
              <li>
                <span className="login-journey-node" aria-hidden="true">
                  <img src={nodeFindings} alt="" width={44} height={44} />
                </span>
                Findings
              </li>
            </ol>
          </div>
        </div>
        <p className="login-trust">
          Workspace-granted accounts · HttpOnly session cookie · Project-scoped
          scans
        </p>
      </aside>
      <main className="login-main">
        <div className="login-card">
          <div className="login-brand">
            <BrandLogo variant="lockup" height={56} />
          </div>
          <h2>Sign in</h2>
          <p className="login-sub">
            Use the account your workspace owner granted.
          </p>
          <form onSubmit={submit} aria-busy={busy}>
            {provider !== "database" && (
              <div className="alert info" role="status">
                This workspace uses {provider} authentication. Database sign-in
                is unavailable here.
              </div>
            )}
            <label>
              Email address
              <div className="login-field">
                <Mail
                  className="login-field-icon"
                  size={16}
                  aria-hidden="true"
                />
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
              Password
              <div className="login-field">
                <Lock
                  className="login-field-icon"
                  size={16}
                  aria-hidden="true"
                />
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
                  className="login-field-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword(!showPassword)}
                  disabled={busy}
                >
                  {showPassword ? (
                    <EyeOff size={16} aria-hidden="true" />
                  ) : (
                    <Eye size={16} aria-hidden="true" />
                  )}
                </button>
              </div>
            </label>
            {error && (
              <div className="alert danger" role="alert">
                {error}
              </div>
            )}
            <button
              className="primary login-submit"
              type="submit"
              disabled={busy || provider !== "database"}
            >
              {busy ? "Signing in…" : "Sign in"}
            </button>
            {busy && (
              <div
                className="login-progress"
                role="status"
                aria-live="polite"
                aria-label="Opening your security workspace"
              >
                Opening your security workspace…
              </div>
            )}
          </form>
          <p className="login-help">
            Need access? Contact your SecureHub workspace owner. Single sign-on
            and password reset are not available in this workspace.
          </p>
        </div>
      </main>
    </div>
  );
}
