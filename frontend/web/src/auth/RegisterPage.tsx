import React, { useState } from "react";
import { authenticationApi } from "../api/endpoints/authentication";

export function RegisterPage({
  onRegistered,
}: {
  onRegistered: (email: string) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);

    try {
      await authenticationApi.register(email, password, name);
      onRegistered(email);
    } catch (problem: unknown) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Registration failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <main>
        <div className="login-card">
          <span className="login-kicker">SECURE WORKSPACE ACCESS</span>

          <h2>Create your account</h2>

          <p>
            Register for a SecureHub account. You will need to verify your email
            address before signing in.
          </p>

          <form onSubmit={submit} aria-busy={busy}>
            <label>
              Name
              <div className="login-input">
                <input
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  required
                  disabled={busy}
                />
              </div>
            </label>

            <label>
              Email address
              <div className="login-input">
                <span>＠</span>
                <input
                  type="email"
                  autoComplete="email"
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
              <div className="login-input">
                <input
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a password"
                  required
                  minLength={8}
                  disabled={busy}
                />
              </div>
            </label>

            <label>
              Confirm password
              <div className="login-input">
                <input
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  required
                  minLength={8}
                  disabled={busy}
                />
              </div>
            </label>

            {error && (
              <div className="alert danger" role="alert">
                {error}
              </div>
            )}

            <button className="primary" type="submit" disabled={busy}>
              {busy ? "Creating account…" : "Create account →"}
            </button>
          </form>

          <p className="login-help">
            Already have an account?{" "}
            <button
              type="button"
              onClick={() => window.history.back()}
              disabled={busy}
            >
              Sign in
            </button>
          </p>
        </div>
      </main>
    </div>
  );
}
