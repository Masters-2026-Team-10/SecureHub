import { useEffect, useState } from "react";
import type { apiRequest } from "../../api/client";
import type {
  AiSettings,
  NotificationPreferences,
  Project,
  ProjectMembers,
  ProjectNotifications,
  TelegramStatus,
} from "../../types/domain";

interface SettingsProps {
  projectId: string;
  project: Project;
  members: ProjectMembers;
  notifications: ProjectNotifications;
  telegram: TelegramStatus;
  aiSettings: AiSettings;
  api: typeof apiRequest;
  reload: () => Promise<unknown>;
}

export function Settings({
  projectId,
  project,
  members,
  notifications,
  telegram,
  aiSettings,
  api,
  reload,
}: SettingsProps) {
  const [email, setEmail] = useState(""),
    [role, setRole] = useState("VIEWER"),
    [msg, setMsg] = useState(""),
    [prefs, setPrefs] = useState<NotificationPreferences>(
      notifications.preferences || {},
    ),
    [memberQuery, setMemberQuery] = useState(""),
    [memberSort, setMemberSort] = useState<"displayName" | "email" | "role">(
      "displayName",
    );
  const [aiProvider, setAiProvider] = useState(aiSettings.selected || "ollama");
  const visibleMembers = [...(members.members || [])]
    .filter((m) =>
      `${m.displayName} ${m.email} ${m.role}`
        .toLowerCase()
        .includes(memberQuery.toLowerCase()),
    )
    .sort((a, b) =>
      String(a[memberSort] || "").localeCompare(String(b[memberSort] || "")),
    );
  useEffect(() => setPrefs(notifications.preferences || {}), [notifications]);
  useEffect(() => setAiProvider(aiSettings.selected || "ollama"), [aiSettings]);
  const invite = async () => {
    try {
      const r = await api<{ temporaryPassword?: string; accepted?: boolean }>(
        `/v1/projects/${projectId}/invitations`,
        { method: "POST", body: JSON.stringify({ email, role }) },
      );
      setMsg(
        r.temporaryPassword
          ? `User created and granted access. Temporary password: ${r.temporaryPassword}`
          : r.accepted
            ? "User granted project access."
            : "Invitation stored; email delivery is not configured.",
      );
      setEmail("");
      reload();
    } catch (e: unknown) {
      setMsg(
        e instanceof Error ? e.message : "Could not grant project access.",
      );
    }
  };
  const save = async () => {
    try {
      await api(`/v1/projects/${projectId}/notification-preferences`, {
        method: "PUT",
        body: JSON.stringify({
          in_app: prefs.inApp ?? true,
          telegram: prefs.telegram ?? false,
          scan_completed: prefs.scanCompleted ?? true,
          high_findings: prefs.highFindings ?? true,
        }),
      });
      setMsg("Notification preferences saved.");
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : "Could not save preferences.");
    }
  };
  const connectTelegram = async () => {
    try {
      const result = await api<{ url: string }>(
        `/v1/projects/${projectId}/telegram/link`,
        { method: "POST" },
      );
      window.open(result.url, "_blank", "noopener,noreferrer");
      setMsg(
        "Telegram opened. Select Start in the bot within 10 minutes, then refresh this page.",
      );
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : "Could not connect Telegram.");
    }
  };
  const disconnectTelegram = async () => {
    try {
      await api(`/v1/projects/${projectId}/telegram`, {
        method: "DELETE",
      });
      setMsg("Telegram disconnected.");
      reload();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : "Could not disconnect Telegram.");
    }
  };
  const saveAiProvider = async () => {
    try {
      await api(`/v1/projects/${projectId}/ai-settings`, {
        method: "PUT",
        body: JSON.stringify({ provider: aiProvider }),
      });
      setMsg("AI provider saved for this project.");
      reload();
    } catch (e: unknown) {
      setMsg(
        e instanceof Error ? e.message : "Could not save the AI provider.",
      );
    }
  };
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Project settings</h1>
          <p>
            Manage membership, roles, notifications, and project safeguards.
          </p>
        </div>
      </div>
      <div className="settingsgrid">
        <section className="card">
          <h3>AI security analysis</h3>
          <p>
            Select the model service used for false-positive assessment,
            summaries, remediation, and scan conversations in this project.
          </p>
          <label>
            Provider
            <select
              value={aiProvider}
              disabled={!aiSettings.canManage}
              onChange={(e) => setAiProvider(e.target.value)}
            >
              {(aiSettings.providers || []).map((p) => (
                <option key={p.id} value={p.id} disabled={!p.configured}>
                  {p.name} — {p.model}
                  {p.configured ? "" : " (not configured)"}
                </option>
              ))}
            </select>
          </label>
          {(aiSettings.providers || []).find((p) => p.id === aiProvider)
            ?.hosted && (
            <div className="alert info">
              Hosted analysis sends bounded finding evidence and
              security-reference excerpts to the selected provider. API keys
              remain on the server.
            </div>
          )}
          <p>
            <small>
              Fallback provider: {aiSettings.fallback || "ollama"}. Free-tier
              quotas and rate limits are controlled by the provider.
            </small>
          </p>
          {aiSettings.canManage && (
            <button className="primary" onClick={saveAiProvider}>
              Save AI provider
            </button>
          )}
        </section>
        <section className="card">
          <h3>Members and access</h3>
          <div className="tabletools">
            <input
              value={memberQuery}
              onChange={(e) => setMemberQuery(e.target.value)}
              placeholder="Filter members…"
            />
            <select
              value={memberSort}
              onChange={(e) =>
                setMemberSort(e.target.value as typeof memberSort)
              }
            >
              <option value="displayName">Sort by name</option>
              <option value="email">Sort by email</option>
              <option value="role">Sort by role</option>
            </select>
          </div>
          <table>
            <thead>
              <tr>
                <th>User</th>
                <th>Email</th>
                <th>Role</th>
              </tr>
            </thead>
            <tbody>
              {visibleMembers.map((m) => (
                <tr key={m.email}>
                  <td>{m.displayName}</td>
                  <td>{m.email}</td>
                  <td>
                    <span className="pill blue">{m.role}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {project.role === "OWNER" && (
            <div className="invite">
              <h4>Grant project access</h4>
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@demo.local, editor@demo.local, or viewer@demo.local"
              />
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                <option>VIEWER</option>
                <option>EDITOR</option>
                <option>OWNER</option>
              </select>
              <button className="primary" onClick={invite}>
                Invite / grant access
              </button>
            </div>
          )}
        </section>
        <section className="card">
          <h3>Notification preferences</h3>
          <div className={"alert " + (telegram.connected ? "success" : "info")}>
            {telegram.connected
              ? `Telegram connected${telegram.username ? ` as @${telegram.username}` : ""}.`
              : telegram.configured
                ? "Connect your Telegram account before enabling delivery."
                : "The administrator must configure the Telegram bot token first."}
          </div>
          {telegram.connected ? (
            <button className="secondary" onClick={disconnectTelegram}>
              Disconnect Telegram
            </button>
          ) : (
            <button
              className="secondary"
              onClick={connectTelegram}
              disabled={!telegram.configured}
            >
              Connect Telegram
            </button>
          )}
          {(
            [
              ["inApp", "In-app notifications"],
              ["scanCompleted", "Scan completion"],
              ["highFindings", "High-severity findings"],
              ["telegram", "Telegram delivery"],
            ] as const
          ).map(([k, l]) => (
            <label className="toggle" key={k}>
              <input
                type="checkbox"
                checked={!!prefs[k]}
                disabled={k === "telegram" && !telegram.connected}
                onChange={() => setPrefs({ ...prefs, [k]: !prefs[k] })}
              />
              <span />
              {l}
            </label>
          ))}
          <button className="primary" onClick={save}>
            Save preferences
          </button>
          <h4>Recent notifications</h4>
          {notifications.notifications?.slice(0, 4).map((n) => (
            <div className="notification" key={n.id}>
              <b>{n.title}</b>
              <small>{new Date(n.createdAt).toLocaleString()}</small>
              <p>{n.body}</p>
            </div>
          ))}
        </section>
      </div>
      {msg && <div className="alert info">{msg}</div>}
    </>
  );
}
