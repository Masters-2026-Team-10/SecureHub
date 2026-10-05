import { useState } from "react";
import { ScanHistory } from "./ScanHistory";
import { ScanProfileForm } from "./ScanProfileForm";
import type {
  ScanProfile,
  ScanProfileInput,
  ScanTypeDefinition,
  RepositoryOption,
} from "./scan.types";
import type { ProjectRole, Scan } from "../../types/domain";
import type { apiRequest } from "../../api/client";

interface ProjectScansProps {
  projectId: string;
  repos: RepositoryOption[];
  scans: Scan[];
  profiles?: ScanProfile[];
  scanTypes?: ScanTypeDefinition[];
  role: ProjectRole;
  api: typeof apiRequest;
  reload: () => Promise<unknown>;
  onView: (scan: Scan) => void;
}

export function ProjectScans({
  projectId,
  repos,
  scans,
  profiles = [],
  scanTypes = [],
  role,
  api,
  reload,
  onView,
}: ProjectScansProps) {
  const [tab, setTab] = useState("SAST");
  const [editing, setEditing] = useState<ScanProfile | null>(null);
  const [message, setMessage] = useState("");
  const registered: ScanTypeDefinition[] = scanTypes.length
    ? scanTypes
    : [
        {
          id: "SAST",
          label: "Code scanning",
          description: "Git repositories with Semgrep",
          targetKind: "repository",
          icon: "⌘",
          configured: true,
        },
        {
          id: "DAST",
          label: "Website scanning",
          description: "Authorized HTTPS sites with ZAP",
          targetKind: "url",
          icon: "◎",
          configured: true,
        },
      ];
  const active =
    registered.find((scanner) => scanner.id === tab) || registered[0];
  const empty = (kind: string): ScanProfileInput => ({
    scan_type: kind,
    name: "",
    repository_id: repos[0]?.id || "",
    target_url: "",
    frequency: "MANUAL",
    schedule_hour: 2,
    schedule_day: 1,
    enabled: true,
    authorization_confirmed: false,
  });
  const [form, setForm] = useState<ScanProfileInput>(() => empty("SAST"));
  const selectTab = (kind: string) => {
    setTab(kind);
    setEditing(null);
    setForm(empty(kind));
    setMessage("");
  };
  const save = async () => {
    try {
      await api(
        `/v1/projects/${projectId}/scan-profiles${editing ? `/${editing.id}` : ""}`,
        {
          method: editing ? "PUT" : "POST",
          body: JSON.stringify(form),
        },
      );
      setMessage(
        editing ? "Scan configuration updated." : "Scan configuration added.",
      );
      setEditing(null);
      setForm(empty(tab));
      reload();
    } catch (problem: unknown) {
      setMessage(
        problem instanceof Error
          ? problem.message
          : "Could not save the scan configuration.",
      );
    }
  };
  const edit = (profile: ScanProfile) => {
    setEditing(profile);
    setTab(profile.scanType);
    setForm({
      scan_type: profile.scanType,
      name: profile.name,
      repository_id: profile.repositoryId || "",
      target_url: profile.targetUrl || "",
      frequency: profile.frequency as ScanProfileInput["frequency"],
      schedule_hour: profile.scheduleHour,
      schedule_day: profile.scheduleDay,
      enabled: profile.enabled,
      authorization_confirmed: profile.authorizationConfirmed,
    });
    window.scrollTo({ top: 120, behavior: "smooth" });
  };
  const toggle = async (profile: ScanProfile) => {
    try {
      await api(`/v1/projects/${projectId}/scan-profiles/${profile.id}`, {
        method: "PUT",
        body: JSON.stringify({
          scan_type: profile.scanType,
          name: profile.name,
          repository_id: profile.repositoryId,
          target_url: profile.targetUrl,
          frequency: profile.frequency,
          schedule_hour: profile.scheduleHour,
          schedule_day: profile.scheduleDay,
          enabled: !profile.enabled,
          authorization_confirmed: profile.authorizationConfirmed,
        }),
      });
      setMessage(
        profile.enabled
          ? "Future scheduled scans stopped."
          : "Scheduled scans resumed.",
      );
      reload();
    } catch (problem: unknown) {
      setMessage(
        problem instanceof Error
          ? problem.message
          : "Could not update the scan schedule.",
      );
    }
  };
  const run = async (profile: ScanProfile) => {
    try {
      await api(`/v1/projects/${projectId}/scan-profiles/${profile.id}/run`, {
        method: "POST",
      });
      setMessage("Scan queued. Progress will update automatically.");
      reload();
    } catch (problem: unknown) {
      setMessage(
        problem instanceof Error
          ? problem.message
          : "Could not start the scan.",
      );
    }
  };
  const visible = profiles.filter((profile) => profile.scanType === tab);
  return (
    <>
      <div className="scanTypeTabs">
        {registered.map((scanner) => (
          <button
            key={scanner.id}
            className={tab === scanner.id ? "active" : ""}
            onClick={() => selectTab(scanner.id)}
            disabled={!scanner.configured}
          >
            <b>{scanner.icon || "◇"}</b>
            <span>
              {scanner.label}
              <small>
                {scanner.description}
                {scanner.configured ? "" : " · worker not configured"}
              </small>
            </span>
          </button>
        ))}
      </div>
      <div className="scanworkspace">
        <ScanProfileForm
          form={form}
          type={active}
          repositories={repos}
          editing={Boolean(editing)}
          disabled={role === "VIEWER"}
          message={message}
          onChange={setForm}
          onSave={save}
          onCancel={() => {
            setEditing(null);
            setForm(empty(tab));
          }}
        />
        <section className="card savedprofiles">
          <div className="cardtitle">
            <div>
              <h3>Saved {active.label.toLowerCase()} profiles</h3>
              <p>Edit, run now, or stop future scheduled scans.</p>
            </div>
            <span className="pill blue">{visible.length} configured</span>
          </div>
          {visible.map((profile) => (
            <div className="profileitem" key={profile.id}>
              <div className="profileicon">{active.icon || "◇"}</div>
              <span>
                <b>{profile.name}</b>
                <small>{profile.repositoryName || profile.targetUrl}</small>
                <small>
                  {profile.frequency === "MANUAL"
                    ? "Manual only"
                    : `${profile.frequency.toLowerCase()} · next ${profile.nextRunAt ? new Date(profile.nextRunAt).toLocaleString() : "paused"}`}
                </small>
              </span>
              <em className={"pill " + (profile.enabled ? "green" : "gray")}>
                {profile.enabled ? "Active" : "Paused"}
              </em>
              <div>
                <button
                  className="secondary"
                  onClick={() => run(profile)}
                  disabled={role === "VIEWER"}
                >
                  Run now
                </button>
                <button
                  className="secondary"
                  onClick={() => edit(profile)}
                  disabled={role === "VIEWER"}
                >
                  Edit
                </button>
                <button
                  className="secondary"
                  onClick={() => toggle(profile)}
                  disabled={role === "VIEWER"}
                >
                  {profile.enabled ? "Stop future scans" : "Resume"}
                </button>
              </div>
            </div>
          ))}
          {!visible.length && (
            <div className="empty">
              No {active.label.toLowerCase()} configurations yet.
            </div>
          )}
        </section>
      </div>
      <section className="card">
        <h3>Scan history</h3>
        <ScanHistory scans={scans} onView={onView} />
      </section>
    </>
  );
}
export function AllScans({
  scans,
  onOpen,
  onView,
}: {
  scans: Scan[];
  onOpen: () => void;
  onView: (scan: Scan) => void;
}) {
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Scans</h1>
          <p>Monitor scan activity across the active project.</p>
        </div>
        <button className="primary" onClick={onOpen}>
          Start a scan
        </button>
      </div>
      <section className="card">
        <ScanHistory scans={scans} onView={onView} />
      </section>
    </>
  );
}
