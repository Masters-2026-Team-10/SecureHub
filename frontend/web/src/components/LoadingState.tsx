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
      <div className="app-loader-mark" aria-hidden="true">
        <span className="app-loader-ring" />
        <span className="app-loader-ring" />
        <span className="app-loader-core">
          <span />
        </span>
      </div>
      <div className="app-loader-copy">
        <b>SecureHub</b>
        <span>{label}</span>
      </div>
      <span className="app-loader-track" aria-hidden="true">
        <span />
      </span>
    </div>
  );
}
