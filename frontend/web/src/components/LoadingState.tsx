import { LoaderCircle } from "lucide-react";

export function LoadingState({
  label = "Loading SecureHub…",
}: {
  label?: string;
}) {
  return (
    <div
      className="app-loading"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <LoaderCircle className="spin" size={18} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
