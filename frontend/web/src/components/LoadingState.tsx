export function LoadingState({
  label = "Loading SecureHub…",
}: {
  label?: string;
}) {
  return (
    <div className="app-loading" role="status" aria-live="polite">
      {label}
    </div>
  );
}
