import { useEffect, useState } from "react";
export function ConnectivityBanner() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  return online ? null : (
    <div className="alert warn" role="status">
      You’re offline. Displayed data may be out of date. Reconnect before
      submitting changes.
    </div>
  );
}
