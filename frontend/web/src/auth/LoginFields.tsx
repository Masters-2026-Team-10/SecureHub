import { useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";

export function PasswordInput({
  label,
  value,
  onChange,
  autoComplete,
  disabled,
  placeholder = "Enter your password",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  disabled: boolean;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <label>
      {label}
      <div className="login-field">
        <Lock className="login-field-icon" size={16} aria-hidden="true" />
        <input
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          required
          minLength={8}
          disabled={disabled}
        />
        <button
          type="button"
          className="login-field-toggle"
          aria-label={
            visible
              ? `Hide ${label.toLowerCase()}`
              : `Show ${label.toLowerCase()}`
          }
          onClick={() => setVisible(!visible)}
          disabled={disabled}
        >
          {visible ? (
            <EyeOff size={16} aria-hidden="true" />
          ) : (
            <Eye size={16} aria-hidden="true" />
          )}
        </button>
      </div>
    </label>
  );
}

/** Six to eight digit code from an authenticator app, SMS or email. */
export function CodeInput({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <label>
      Verification code
      <input
        className="login-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6,8}"
        maxLength={8}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, ""))}
        required
        disabled={disabled}
      />
    </label>
  );
}

export function errorMessage(problem: unknown, fallback: string): string {
  return problem instanceof Error ? problem.message : fallback;
}
