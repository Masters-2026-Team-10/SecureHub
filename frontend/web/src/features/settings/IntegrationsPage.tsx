import { useState } from "react";
import {
  CircleCheck,
  GitBranch,
  HardDrive,
  KeyRound,
  Send,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import { IconAction } from "../../components/IconAction";

export interface Integration {
  id: string;
  name: string;
  mode: string;
  configured: boolean;
}

const INTEGRATION_ICONS: Record<string, LucideIcon> = {
  github: GitBranch,
  google: KeyRound,
  microsoft: KeyRound,
  ai: Sparkles,
  telegram: Send,
  storage: HardDrive,
};

export function IntegrationPage({
  items,
  onManage,
}: {
  items: Integration[];
  onManage: (item: Integration) => void;
}) {
  const [selected, setSelected] = useState<Integration | null>(null);
  const guidance: Record<string, string> = {
    github:
      "Register and manage approved repositories from the project Scans form.",
    google:
      "Google OIDC credentials are administrator-managed in .env. Restart the application after changing them.",
    microsoft:
      "Microsoft OIDC credentials are administrator-managed in .env. Restart the application after changing them.",
    ai: "The AI provider is set by the administrator in .env (AI_PROVIDER). Review AI Guardrails for the provider in use and project limits.",
    telegram:
      "Link your Telegram account and delivery preferences in Settings, under Notifications.",
    storage:
      "S3-compatible evidence storage is configured server-side in .env. Reports and evidence exports use the active storage policy.",
  };
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Integrations</h1>
          <p>Source, identity, AI, and messaging providers.</p>
        </div>
      </div>
      <div className="integrationcards">
        {items.map((x) => {
          const Icon = INTEGRATION_ICONS[x.id] ?? KeyRound;
          return (
            <section className="card integration" key={x.id}>
              <div className="integrationicon" aria-hidden="true">
                <Icon size={18} />
              </div>
              <div>
                <h3>{x.name}</h3>
                <p>Mode: {x.mode}</p>
              </div>
              <span className={"pill " + (x.configured ? "green" : "gray")}>
                {x.configured ? (
                  <>
                    <CircleCheck size={14} aria-hidden="true" />
                    Connected
                  </>
                ) : (
                  "Not configured"
                )}
              </span>
              <button className="secondary" onClick={() => setSelected(x)}>
                {x.configured ? "Manage" : "Setup instructions"}
              </button>
            </section>
          );
        })}
      </div>
      {selected && (
        <section className="card" style={{ marginTop: 16 }}>
          <div className="sectionhead">
            <div>
              <h2>{selected.name}</h2>
              <p>{guidance[selected.id]}</p>
            </div>
            <IconAction label="Close" onClick={() => setSelected(null)}>
              <X size={18} />
            </IconAction>
          </div>
          <div
            className={"alert " + (selected.configured ? "success" : "warn")}
          >
            {selected.configured
              ? `Connected in ${selected.mode} mode.`
              : "Credentials are not configured. Add the documented server-side environment variables and restart SecureHub."}
          </div>
          {["github", "ai", "telegram"].includes(selected.id) && (
            <button className="primary" onClick={() => onManage(selected)}>
              Open management page
            </button>
          )}
        </section>
      )}
      <div className="alert info">
        Run <code>./scripts/local_setup/securehub configure integrations</code>{" "}
        to create the configuration file. External account authorization flows
        are not implemented yet.
      </div>
    </>
  );
}
