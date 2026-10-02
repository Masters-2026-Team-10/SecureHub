export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  return (
    <span className={`status ${normalized}`}>
      {status === "RUNNING" && <i />}
      {status}
    </span>
  );
}
