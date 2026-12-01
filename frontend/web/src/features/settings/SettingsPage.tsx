import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Plus, Trash2 } from "lucide-react";
import { useSearchParams } from "react-router";
import { IconAction } from "../../components/IconAction";
import { Modal } from "../../components/Modal";
import { useToast } from "../../components/Toaster";
import { projectsApi } from "../../api/endpoints/projects";
import type { apiRequest } from "../../api/client";
import type {
  NotificationPreferences,
  Project,
  ProjectNotifications,
  ProjectRole,
  TelegramStatus,
} from "../../types/domain";
import { loadVisiblePeople, type VisiblePerson } from "./peopleDirectory";

const AUTH_PROVIDER = (
  import.meta.env.VITE_AUTH_PROVIDER ||
  import.meta.env.AUTH_PROVIDER ||
  "database"
)
  .trim()
  .toLowerCase();
const INVITE_HINT =
  AUTH_PROVIDER === "cognito"
    ? "Use their email. Someone who has already signed in gets access immediately. Anyone else gets access after they sign in with this email (new users register first)."
    : "Use their email. An existing account gets access immediately. An unknown email creates a local account and shows a one-time password once.";

interface SettingsProps {
  projectId: string;
  project: Project;
  projects: Project[];
  notifications: ProjectNotifications;
  telegram: TelegramStatus;
  callerEmail: string;
  api: typeof apiRequest;
  reload: () => Promise<unknown>;
  onChooseProject: (id: string) => void;
}

export function Settings({
  projectId,
  project,
  projects,
  notifications,
  telegram,
  callerEmail,
  api,
  reload,
  onChooseProject,
}: SettingsProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawSection =
    searchParams.get("section") || searchParams.get("tab") || "";
  const section = /notif/i.test(rawSection) ? "notifications" : "users";
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Settings</h1>
          <p>People you can see, and your notification preferences.</p>
        </div>
      </div>
      <div className="subtabs" role="tablist" aria-label="Settings sections">
        <button
          type="button"
          role="tab"
          aria-selected={section === "users"}
          className={section === "users" ? "active" : ""}
          onClick={() =>
            setSearchParams((current) => {
              const next = new URLSearchParams(current);
              next.delete("section");
              next.delete("tab");
              return next;
            })
          }
        >
          Users
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === "notifications"}
          className={section === "notifications" ? "active" : ""}
          onClick={() =>
            setSearchParams((current) => {
              const next = new URLSearchParams(current);
              next.set("section", "notifications");
              next.delete("tab");
              return next;
            })
          }
        >
          Notification
        </button>
      </div>
      {section === "users" ? (
        <UsersSettings
          project={project}
          projects={projects}
          callerEmail={callerEmail}
          sessionToken={callerEmail}
        />
      ) : (
        <NotificationSettings
          project={project}
          projects={projects}
          projectId={projectId}
          notifications={notifications}
          telegram={telegram}
          api={api}
          reload={reload}
          onChooseProject={onChooseProject}
        />
      )}
    </>
  );
}

function UsersSettings({
  project,
  projects,
  callerEmail,
  sessionToken,
}: {
  project: Project;
  projects: Project[];
  callerEmail: string;
  sessionToken: string;
}) {
  const [query, setQuery] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<ProjectRole>("VIEWER");
  const notify = useToast();
  const [invitePassword, setInvitePassword] = useState("");
  const [inviting, setInviting] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteProjectIds, setInviteProjectIds] = useState<string[]>([]);
  const ownedProjects = useMemo(
    () => projects.filter((item) => item.role === "OWNER"),
    [projects],
  );
  const invitingRef = useRef(false);
  invitingRef.current = inviting;
  const closeInvite = useCallback(() => {
    if (invitingRef.current) return;
    setInviteOpen(false);
  }, []);
  const [sortKey, setSortKey] = useState<"displayName" | "email">(
    "displayName",
  );
  const [people, setPeople] = useState<VisiblePerson[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<VisiblePerson | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    void loadVisiblePeople(projects, (id) => projectsApi.members(id)).then(
      (result) => {
        if (!active) return;
        setPeople(result.people);
        setFailed(result.failed);
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, [projects, sessionToken]);
  const rows = useMemo(
    () =>
      [...people]
        .filter((person) =>
          `${person.displayName} ${person.email}`
            .toLowerCase()
            .includes(query.toLowerCase()),
        )
        .sort((a, b) =>
          String(a[sortKey] || "").localeCompare(String(b[sortKey] || "")),
        ),
    [people, query, sortKey],
  );
  const changeRole = async (
    person: VisiblePerson,
    access: VisiblePerson["projects"][number],
    role: ProjectRole,
  ) => {
    if (!access.userId || !access.canEdit || saving) return;
    setSaving(true);
    try {
      await projectsApi.updateMember(access.projectId, access.userId, role);
      setPeople((current) =>
        current.map((item) =>
          item.key === person.key
            ? {
                ...item,
                projects: item.projects.map((entry) =>
                  entry.projectId === access.projectId
                    ? { ...entry, role }
                    : entry,
                ),
              }
            : item,
        ),
      );
      setSelected((current) =>
        current && current.key === person.key
          ? {
              ...current,
              projects: current.projects.map((entry) =>
                entry.projectId === access.projectId
                  ? { ...entry, role }
                  : entry,
              ),
            }
          : current,
      );
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not update the role.",
        "danger",
      );
    } finally {
      setSaving(false);
    }
  };
  const [confirmRemoveId, setConfirmRemoveId] = useState("");
  // The API refuses an Owner removing themselves; hide that action.
  const canRemove = (
    person: VisiblePerson,
    access: VisiblePerson["projects"][number],
  ) => access.canEdit && person.email !== callerEmail;
  const canRemoveSelected = Boolean(
    selected?.projects.some((access) => canRemove(selected, access)),
  );
  const removeAccess = async (
    person: VisiblePerson,
    access: VisiblePerson["projects"][number],
  ) => {
    if (!access.userId || !access.canEdit || saving) return;
    setSaving(true);
    try {
      await projectsApi.removeMember(access.projectId, access.userId);
      const withoutAccess = (item: VisiblePerson) => ({
        ...item,
        projects: item.projects.filter(
          (entry) => entry.projectId !== access.projectId,
        ),
      });
      setPeople((current) =>
        current
          .map((item) => (item.key === person.key ? withoutAccess(item) : item))
          .filter((item) => item.projects.length),
      );
      setSelected((current) => {
        if (!current || current.key !== person.key) return current;
        const next = withoutAccess(current);
        return next.projects.length ? next : null;
      });
      notify(
        `${person.email} no longer has access to ${access.projectName}.`,
        "success",
      );
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not remove access.",
        "danger",
      );
    } finally {
      setSaving(false);
      setConfirmRemoveId("");
    }
  };
  const openInvite = (email = "", excludeProjectIds: string[] = []) => {
    const excludedProjectIds = new Set(excludeProjectIds);
    const available = ownedProjects.filter(
      (item) => !excludedProjectIds.has(item.id),
    );
    const preferred =
      available.find((item) => item.id === project.id) || available[0];
    setInviteEmail(email);
    setInviteProjectIds(preferred ? [preferred.id] : []);
    setInvitePassword("");
    setInviteOpen(true);
  };
  const toggleInviteProject = (id: string, checked: boolean) =>
    setInviteProjectIds((current) =>
      checked ? [...current, id] : current.filter((item) => item !== id),
    );
  const invite = async (event: FormEvent) => {
    event.preventDefault();
    const inviteProjectIdSet = new Set(inviteProjectIds);
    const targets = ownedProjects.filter((item) =>
      inviteProjectIdSet.has(item.id),
    );
    if (!targets.length || inviting) return;
    const email = inviteEmail.trim();
    setInviting(true);
    const added: string[] = [];
    const pending: string[] = [];
    const failures: string[] = [];
    const failedIds: string[] = [];
    let warning = "";
    let password = "";
    // One request per project keeps the server-side Owner check per project.
    // Sequential, so a new local account is created once and then reused.
    for (const target of targets) {
      try {
        const result = await projectsApi.invite(target.id, {
          email,
          role: inviteRole,
        });
        if (result.accepted) added.push(target.name);
        else pending.push(target.name);
        warning ||= result.warning || "";
        password ||= result.temporaryPassword || "";
      } catch (error) {
        const reason =
          error instanceof Error ? error.message : "Could not add that person.";
        failures.push(`${target.name}: ${reason}`);
        failedIds.push(target.id);
      }
    }
    // A retry finds the account already created and returns no password, so
    // keep the one already shown until the owner opens a new invite.
    if (password) setInvitePassword(password);
    if (added.length) {
      notify(
        `${email} now has ${inviteRole} access on ${added.join(", ")}.`,
        "success",
      );
    }
    if (pending.length) {
      notify(
        `Invitation pending for ${email} on ${pending.join(", ")}. ${warning}`.trim(),
        "info",
      );
    }
    if (failures.length) notify(failures.join(" "), "danger");
    if (!failures.length && !password) setInviteOpen(false);
    // Keep only failed projects selected so a retry skips the ones that worked.
    if (failures.length) setInviteProjectIds(failedIds);
    else setInviteEmail("");
    try {
      const refreshed = await loadVisiblePeople(projects, (id) =>
        projectsApi.members(id),
      );
      setPeople(refreshed.people);
      setFailed(refreshed.failed);
    } finally {
      setInviting(false);
    }
  };
  const inviteProjectIdSet = new Set(inviteProjectIds);
  return (
    <section className="card">
      <div className="cardtitle">
        <div>
          <h2>People in projects you can access</h2>
          <p>
            This list is assembled from memberships of projects you can open. It
            is not an application-wide user directory.
          </p>
        </div>
        {ownedProjects.length > 0 && (
          <IconAction label="Add person" onClick={() => openInvite()}>
            <Plus size={18} />
          </IconAction>
        )}
      </div>
      {invitePassword && (
        <div className="alert warn" role="status">
          <span>
            One-time password: {invitePassword}. Share it securely. It is not
            shown again.
          </span>{" "}
          <button type="button" onClick={() => setInvitePassword("")}>
            Dismiss
          </button>
        </div>
      )}
      {ownedProjects.length === 0 && (
        <p className="field-hint">
          Only a project Owner can add people. You do not own any projects.
        </p>
      )}
      {ownedProjects.length > 0 && (
        <Modal
          title="Add someone to projects"
          open={inviteOpen}
          onClose={closeInvite}
        >
          <form
            className="project-create"
            onSubmit={(event) => void invite(event)}
          >
            <p className="field-hint">{INVITE_HINT}</p>
            <label>
              Email
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                disabled={inviting}
              />
            </label>
            <label>
              Role
              <select
                aria-label="Invitation role"
                value={inviteRole}
                onChange={(event) =>
                  setInviteRole(event.target.value as ProjectRole)
                }
                disabled={inviting}
              >
                <option value="VIEWER">VIEWER</option>
                <option value="EDITOR">EDITOR</option>
                <option value="OWNER">OWNER</option>
              </select>
            </label>
            <fieldset className="invite-projects">
              <legend>Projects you own</legend>
              {ownedProjects.map((item) => (
                <label key={item.id}>
                  <input
                    type="checkbox"
                    checked={inviteProjectIdSet.has(item.id)}
                    onChange={(event) =>
                      toggleInviteProject(item.id, event.target.checked)
                    }
                    disabled={inviting}
                  />
                  <span>{item.name}</span>
                </label>
              ))}
            </fieldset>
            {invitePassword && (
              <div className="alert warn" role="status">
                One-time password: {invitePassword}. Share it securely. It is
                not shown again.
              </div>
            )}
            <div className="modal-actions">
              <button type="button" onClick={closeInvite} disabled={inviting}>
                Cancel
              </button>
              <button
                className="primary"
                type="submit"
                disabled={inviting || !inviteProjectIds.length}
              >
                {inviting ? "Adding…" : "Add to project"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      <div className="tabletools">
        <input
          aria-label="Search people"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name or email…"
        />
        <select
          aria-label="Sort people"
          value={sortKey}
          onChange={(event) => setSortKey(event.target.value as typeof sortKey)}
        >
          <option value="displayName">Sort by username</option>
          <option value="email">Sort by email</option>
        </select>
      </div>
      {failed.length > 0 && (
        <div className="alert danger" role="status">
          Could not load members for: {failed.join(", ")}. Missing rows are not
          shown as “no access”.
        </div>
      )}
      {loading ? (
        <p>Loading visible people…</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Username</th>
                <th>Email</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((person) => (
                <tr key={person.key}>
                  <td>
                    <button
                      type="button"
                      className="linkbutton"
                      onClick={() => {
                        setConfirmRemoveId("");
                        setSelected(person);
                      }}
                    >
                      {person.displayName}
                    </button>
                  </td>
                  <td>{person.email}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={2}>
                    No matching people in your visible projects.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {selected && (
        <Modal
          title={`Access for ${selected.displayName}`}
          open
          onClose={() => setSelected(null)}
        >
          <p>
            Visible project access only. This is a partial view, not every
            membership that person may have.
          </p>
          <p>
            {selected.displayName} · {selected.email}
          </p>
          <table>
            <thead>
              <tr>
                <th>Project</th>
                <th>Role</th>
                {canRemoveSelected && (
                  <th>
                    <span className="sr-only">Access</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {selected.projects.map((access) => (
                <tr key={access.projectId}>
                  <td>{access.projectName}</td>
                  <td>
                    {access.canEdit ? (
                      <select
                        className="access-role"
                        aria-label={`Role in ${access.projectName}`}
                        value={access.role}
                        disabled={
                          saving ||
                          (selected.email === callerEmail &&
                            access.role === "OWNER")
                        }
                        onChange={(event) =>
                          void changeRole(
                            selected,
                            access,
                            event.target.value as ProjectRole,
                          )
                        }
                      >
                        <option value="VIEWER">VIEWER</option>
                        <option value="EDITOR">EDITOR</option>
                        <option value="OWNER">OWNER</option>
                      </select>
                    ) : access.pending ? (
                      `${access.role} (pending)`
                    ) : (
                      access.role
                    )}
                  </td>
                  {canRemoveSelected && (
                    <td>
                      {canRemove(selected, access) &&
                        (confirmRemoveId === access.projectId ? (
                          <div className="modal-actions">
                            <button
                              type="button"
                              className="primary danger"
                              disabled={saving}
                              onClick={() =>
                                void removeAccess(selected, access)
                              }
                            >
                              {saving ? "Removing…" : "Confirm removal"}
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => setConfirmRemoveId("")}
                            >
                              Keep
                            </button>
                          </div>
                        ) : (
                          <IconAction
                            label={`Remove from ${access.projectName}`}
                            tone="danger"
                            disabled={saving}
                            onClick={() => setConfirmRemoveId(access.projectId)}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </IconAction>
                        ))}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="field-hint">
            Change an existing role here. Pending access starts after their
            first sign-in with that email.
          </p>
          <div className="modal-actions">
            {ownedProjects.some(
              (item) =>
                !selected.projects.some(
                  (access) => access.projectId === item.id,
                ),
            ) && (
              <button
                type="button"
                onClick={() => {
                  const person = selected;
                  setSelected(null);
                  openInvite(
                    person.email,
                    person.projects.map((access) => access.projectId),
                  );
                }}
              >
                Add to another project
              </button>
            )}
            <button type="button" onClick={() => setSelected(null)}>
              Close
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

function NotificationSettings({
  project,
  projects,
  projectId,
  notifications,
  telegram,
  api,
  reload,
  onChooseProject,
}: {
  project: Project;
  projects: Project[];
  projectId: string;
  notifications: ProjectNotifications;
  telegram: TelegramStatus;
  api: typeof apiRequest;
  reload: () => Promise<unknown>;
  onChooseProject: (id: string) => void;
}) {
  const [prefs, setPrefs] = useState<NotificationPreferences>(
    notifications.preferences || {},
  );
  const [dirty, setDirty] = useState(false);
  const notify = useToast();
  useEffect(() => {
    setPrefs(notifications.preferences || {});
    setDirty(false);
  }, [notifications, projectId]);
  const changeProject = (id: string) => {
    if (dirty && !window.confirm("Discard unsaved notification changes?")) {
      return;
    }
    onChooseProject(id);
  };
  const updatePref = (key: keyof NotificationPreferences) => {
    setDirty(true);
    setPrefs((current) => ({ ...current, [key]: !current[key] }));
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
      setDirty(false);
      notify("Notification preferences saved.", "success");
      await reload();
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not save preferences.",
        "danger",
      );
    }
  };
  const connectTelegram = async () => {
    try {
      const result = await api<{ url: string }>(
        `/v1/projects/${projectId}/telegram/link`,
        { method: "POST" },
      );
      window.open(result.url, "_blank", "noopener,noreferrer");
      notify(
        "Telegram opened. Select Start in the bot within 10 minutes, then refresh this page.",
        "info",
      );
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not connect Telegram.",
        "danger",
      );
    }
  };
  const disconnectTelegram = async () => {
    try {
      await api(`/v1/projects/${projectId}/telegram`, { method: "DELETE" });
      notify("Telegram disconnected.", "success");
      await reload();
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Could not disconnect Telegram.",
        "danger",
      );
    }
  };
  return (
    <section className="card">
      <h2>Notification preferences</h2>
      <p>
        These settings apply to you in {project.name}, not to everyone in
        SecureHub.
      </p>
      <label>
        Project
        <select
          aria-label="Notification project"
          value={projectId}
          onChange={(event) => changeProject(event.target.value)}
        >
          {projects.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <div className={"alert " + (telegram.connected ? "success" : "info")}>
        {telegram.connected
          ? `Telegram connected${telegram.username ? ` as @${telegram.username}` : ""}.`
          : telegram.configured
            ? "Connect your Telegram account before enabling delivery."
            : "The administrator must configure the Telegram bot token first."}
      </div>
      {telegram.connected ? (
        <button
          className="secondary"
          type="button"
          onClick={disconnectTelegram}
        >
          Disconnect Telegram
        </button>
      ) : (
        <button
          className="secondary"
          type="button"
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
      ).map(([key, label]) => (
        <label className="toggle" key={key}>
          <input
            type="checkbox"
            checked={!!prefs[key]}
            disabled={key === "telegram" && !telegram.connected}
            onChange={() => updatePref(key)}
          />
          <span />
          {label}
        </label>
      ))}
      <button className="primary" type="button" onClick={() => void save()}>
        Save preferences
      </button>
      <h3>Recent notifications</h3>
      {notifications.notifications?.length ? (
        notifications.notifications.slice(0, 8).map((item) => (
          <div className="notification" key={item.id}>
            <b>{item.title}</b>
            <small>{new Date(item.createdAt).toLocaleString()}</small>
            <p>{item.body}</p>
          </div>
        ))
      ) : (
        <p>No recent notifications for this project.</p>
      )}
    </section>
  );
}
