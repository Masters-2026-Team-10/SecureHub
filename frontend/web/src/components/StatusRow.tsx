import type { ReactNode } from "react";
import {
  CircleCheck,
  CircleMinus,
  CircleX,
  type LucideIcon,
} from "lucide-react";

export type RowStatus = "up" | "down" | "not_running" | "not_configured";

const STATUS: Record<
  RowStatus,
  { label: string; icon: LucideIcon; tone: string }
> = {
  up: { label: "Up", icon: CircleCheck, tone: "green" },
  down: { label: "Down", icon: CircleX, tone: "red" },
  not_running: { label: "Not running", icon: CircleMinus, tone: "gray" },
  not_configured: { label: "Not configured", icon: CircleMinus, tone: "gray" },
};

/** One status line: name, detail, status pill (icon + text, never colour alone) and an optional action. */
export function StatusRow({
  name,
  detail,
  status,
  optional = false,
  statusLabel,
  action,
}: {
  name: ReactNode;
  detail: ReactNode;
  status: RowStatus;
  optional?: boolean;
  statusLabel?: string;
  action?: ReactNode;
}) {
  const view = STATUS[status];
  const Icon = view.icon;
  return (
    <li className={action ? "statusrow has-action" : "statusrow"}>
      <span className="statusrow-name">
        {name}
        {optional && <span className="statusrow-optional"> (optional)</span>}
      </span>
      <span className="statusrow-detail">{detail}</span>
      <span className={`pill ${view.tone}`}>
        <Icon size={14} aria-hidden="true" />
        {statusLabel ?? view.label}
      </span>
      {action && <span className="statusrow-action">{action}</span>}
    </li>
  );
}
