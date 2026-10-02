export function ErrorAlert({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div className="alert danger" role="alert">
      {message}
    </div>
  );
}
