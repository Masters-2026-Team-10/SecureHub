import { useState } from "react";

export interface Integration {
  id: string;
  name: string;
  mode: string;
  configured: boolean;
}

export function IntegrationPage({
  items,
  onManage,
}: {
  items: Integration[];
  onManage: (item: Integration) => void;
}) {
  const [selected, setSelected] = useState<Integration | null>(null);
  const guidance: Record<string, string> = {
    github: "Register and manage approved repositories in Project Sources.",
    google:
      "Google OIDC credentials are administrator-managed in .env. Restart the application after changing them.",
    microsoft:
      "Microsoft OIDC credentials are administrator-managed in .env. Restart the application after changing them.",
    ai: "Choose Ollama, Groq, Cloudflare Workers AI, and project guardrails in Project Settings.",
    telegram:
      "Link each user's Telegram account and delivery preferences in Project Settings.",
    storage:
      "S3-compatible evidence storage is configured server-side in .env. Reports and evidence exports use the active storage policy.",
  };
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Integrations</h1>
          <p>
            Configure source, identity, AI, messaging, and evidence providers.
          </p>
        </div>
      </div>
      <div className="integrationcards">
        {items.map((x) => (
          <section className="card integration" key={x.id}>
            <div className="integrationicon">
              {x.id === "github"
                ? "◆"
                : x.id === "telegram"
                  ? "✈"
                  : x.id === "ai"
                    ? "✦"
                    : "◈"}
            </div>
            <div>
              <h3>{x.name}</h3>
              <p>Mode: {x.mode}</p>
            </div>
            <span className={"pill " + (x.configured ? "green" : "gray")}>
              {x.configured ? "● Connected" : "Not configured"}
            </span>
            <button className="secondary" onClick={() => setSelected(x)}>
              {x.configured ? "Manage" : "Setup instructions"}
            </button>
          </section>
        ))}
      </div>
      {selected && (
        <section className="card" style={{ marginTop: 16 }}>
          <div className="sectionhead">
            <div>
              <h2>{selected.name}</h2>
              <p>{guidance[selected.id]}</p>
            </div>
            <button className="secondary" onClick={() => setSelected(null)}>
              Close
            </button>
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
        Run <code>./securehub configure integrations</code> to create the
        configuration file. External account authorization flows are not
        implemented yet.
      </div>
    </>
  );
}
