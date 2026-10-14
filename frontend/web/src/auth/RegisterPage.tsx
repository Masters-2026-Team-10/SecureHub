import React, { useState } from "react";
import { Mail, User } from "lucide-react";
import { useNavigate } from "react-router";
import { cognitoAuthenticationApi } from "../api/endpoints/cognitoAuthentication";
import { AuthShell } from "./AuthShell";
import { PasswordInput, errorMessage } from "./LoginFields";
import { StepHeading } from "./StepHeading";

export function RegisterPage({
  onRegistered,
}: {
  onRegistered: (email: string) => void;
}) {
  const navigate = useNavigate();
  const [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await cognitoAuthenticationApi.register(email, password, name);
      onRegistered(email);
    } catch (problem: unknown) {
      setError(errorMessage(problem, "Registration failed. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <StepHeading
        title="Create your account"
        description="Register for a SecureHub account. You will need to verify your email address before signing in."
        focusOnMount={false}
      />
      <form onSubmit={submit} aria-busy={busy}>
        <label>
          Name
          <div className="login-field">
            <User className="login-field-icon" size={16} aria-hidden="true" />
            <input
              type="text"
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Your name"
              required
              disabled={busy}
            />
          </div>
        </label>
        <label>
          Email address
          <div className="login-field">
            <Mail className="login-field-icon" size={16} aria-hidden="true" />
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@company.com"
              required
              disabled={busy}
            />
          </div>
        </label>
        <PasswordInput
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          placeholder="Create a password"
          disabled={busy}
        />
        <PasswordInput
          label="Confirm password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          autoComplete="new-password"
          placeholder="Re-enter your password"
          disabled={busy}
        />
        {error && (
          <div className="alert danger" role="alert">
            {error}
          </div>
        )}
        <button className="primary login-submit" type="submit" disabled={busy}>
          {busy ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p className="login-help">
        Already have an account?{" "}
        <button
          type="button"
          className="linkbutton"
          onClick={() => navigate("/login")}
          disabled={busy}
        >
          Sign in
        </button>
      </p>
    </AuthShell>
  );
}
