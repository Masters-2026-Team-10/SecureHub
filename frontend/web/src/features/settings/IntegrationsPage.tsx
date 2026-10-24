import { useState } from "react";
import { X } from "lucide-react";
import { IconAction } from "../../components/IconAction";
import { StatusRow, type RowStatus } from "../../components/StatusRow";
import type { ProjectRole, ServiceHealth } from "../../types/domain";
import { ServiceHealthPanel } from "./ServiceHealthPanel";

export interface Integration {
  id: string;
  name: string;
  mode: string;
  status: RowStatus;
  configured: boolean;
  optional?: boolean;
}

const GUIDANCE: Record<string, string> = {
  github:
    "Register and manage approved repositories from the project Scans form.",
  google:
    "Google OIDC credentials are administrator-managed in .env. Restart the application after changing them.",
  ai: "AI runs on Ollama (AI_BASE_URL and AI_MODEL in .env). When Ollama is unreachable or the model is missing, AI actions are disabled.",
  telegram:
    "Link your Telegram account and delivery preferences in Settings, under Notifications. The status is Down when the bot token is set but the Telegram service is not responding.",
  storage:
    "Optional S3-compatible evidence storage (MinIO). It starts only with the future-infrastructure Docker profile; raw scanner evidence stays in PostgreSQL until then.",
};

/** Short, honest explanation of a row's status for the guidance panel. */
function statusSummary(item: Integration) {
  if (item.status === "up") return `Connected in ${item.mode} mode.`;
  if (item.status === "down")
    return "Configured, but not responding. Check that its service is running.";
  if (item.status === "not_running")
    return "Not running. This integration is optional.";
  return "Credentials are not configured. Add the documented server-side environment variables and restart SecureHub.";
}

const STATUS_LABEL: Partial<Record<RowStatus, string>> = { up: "Connected" };

export function IntegrationPage({
  items,
  role,
  health,
  onCheckHealth,
  onManage,
}: {
  items: Integration[];
  role?: ProjectRole;
  health?: ServiceHealth;
  onCheckHealth?: () => Promise<unknown>;
  onManage: (item: Integration) => void;
}) {
  const [selected, setSelected] = useState<Integration | null>(null);
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Integrations</h1>
          <p>Source, identity, AI, messaging and storage.</p>
        </div>
      </div>
      <section className="card statuslist" aria-labelledby="integrations-list">
        <h2 className="card-heading" id="integrations-list">
          Integrations
        </h2>
        <ul className="statusrows">
          {items.map((item) => {
            const action =
              item.status === "up" ? "Manage" : "Setup instructions";
            return (
              <StatusRow
                key={item.id}
                name={item.name}
                detail={`Mode: ${item.mode}`}
                status={item.status}
                statusLabel={STATUS_LABEL[item.status]}
                optional={item.optional}
                action={
                  <button
                    className="secondary"
                    aria-label={`${action}: ${item.name}`}
                    onClick={() => setSelected(item)}
                  >
                    {action}
                  </button>
                }
              />
            );
          })}
        </ul>
      </section>
      {selected && (
        <section className="card">
          <div className="sectionhead">
            <div>
              <h2>{selected.name}</h2>
              <p>{GUIDANCE[selected.id]}</p>
            </div>
            <IconAction label="Close" onClick={() => setSelected(null)}>
              <X size={18} />
            </IconAction>
          </div>
          <div
            className={
              "alert " + (selected.status === "up" ? "success" : "warn")
            }
          >
            {statusSummary(selected)}
          </div>
          {["github", "telegram"].includes(selected.id) && (
            <button className="primary" onClick={() => onManage(selected)}>
              Open management page
            </button>
          )}
        </section>
      )}
      {/* The API also refuses non-Owners; the role check only avoids rendering an empty card. */}
      {role === "OWNER" && health?.visible && onCheckHealth && (
        <ServiceHealthPanel health={health} onCheck={onCheckHealth} />
      )}
      <div className="alert info">
        Run <code>./scripts/local_setup/securehub configure integrations</code>{" "}
        to create the configuration file. External account authorization flows
        are not implemented yet.
      </div>
    </>
  );
}
