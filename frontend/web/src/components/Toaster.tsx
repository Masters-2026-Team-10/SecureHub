import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import { IconAction } from "./IconAction";

/** How long an action-result toast stays on screen. */
export const TOAST_LIFETIME_MS = 60_000;
const MAX_VISIBLE = 3;

export type ToastKind = "info" | "success" | "danger";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
  actions: ToastAction[];
}

type Notify = (
  message: string,
  kind?: ToastKind,
  actions?: ToastAction[],
) => void;

// Outside a provider (e.g. isolated component tests) notifications are a no-op.
const ToastContext = createContext<Notify>(() => undefined);

/** Shows action results ("Project created", "AI unavailable", …) as transient toasts. */
export function useToast(): Notify {
  return useContext(ToastContext);
}

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: Toast;
  onDismiss: (id: number) => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(
      () => onDismiss(toast.id),
      TOAST_LIFETIME_MS,
    );
    return () => window.clearTimeout(timer);
  }, [toast.id, onDismiss]);
  return (
    <div
      className={`toast alert ${toast.kind}`}
      role={toast.kind === "danger" ? "alert" : "status"}
    >
      <span className="toast-message">{toast.message}</span>
      {toast.actions.map((action) => (
        <button
          key={action.label}
          type="button"
          className="secondary"
          onClick={() => {
            onDismiss(toast.id);
            action.onClick();
          }}
        >
          {action.label}
        </button>
      ))}
      <IconAction
        label="Dismiss notification"
        onClick={() => onDismiss(toast.id)}
      >
        <X size={16} />
      </IconAction>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);
  const dismiss = useCallback(
    (id: number) => setToasts((current) => current.filter((t) => t.id !== id)),
    [],
  );
  const notify = useCallback<Notify>((message, kind = "info", actions = []) => {
    if (!message) return;
    nextId.current += 1;
    const toast = { id: nextId.current, message, kind, actions };
    setToasts((current) => [...current, toast].slice(-MAX_VISIBLE));
  }, []);
  const value = useMemo(() => notify, [notify]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Fixed overlay: toasts never shift page layout. A named section is a
          "Notifications" landmark; a plain div may not carry aria-label. */}
      <section className="toaster" aria-label="Notifications">
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </section>
    </ToastContext.Provider>
  );
}
