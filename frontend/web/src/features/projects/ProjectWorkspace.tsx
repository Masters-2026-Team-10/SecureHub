import { useState, type Dispatch, type SetStateAction } from "react";
import type { apiRequest } from "../../api/client";
import type {
  AiSettings,
  Finding,
  GlobalDocuments,
  Project,
  ProjectDashboard,
  ProjectMembers,
  ProjectNotifications,
  Repository,
  Scan,
  SecurityDocument,
  TelegramStatus,
} from "../../types/domain";
import type { ScanProfile, ScanTypeDefinition } from "../scans/scan.types";
import { Kpi } from "./DashboardPage";
import { ProjectScans } from "../scans/ScansPage";
import { Findings } from "../findings/FindingsPage";
import { Settings } from "../settings/SettingsPage";

interface WorkspaceProps {
  projectId: string;
  project: Project;
  tab: string;
  setTab: (tab: string) => void;
  dashboard: ProjectDashboard;
  repos: Repository[];
  documents: SecurityDocument[];
  globalDocuments: GlobalDocuments;
  scans: Scan[];
  scanProfiles: ScanProfile[];
  scanTypes: ScanTypeDefinition[];
  findings: Finding[];
  members: ProjectMembers;
  notifications: ProjectNotifications;
  telegram: TelegramStatus;
  aiSettings: AiSettings;
  selectedScan: Scan | null;
  setSelectedScan: Dispatch<SetStateAction<Scan | null>>;
  onViewScan: (scan: Scan) => void;
  api: typeof apiRequest;
  reload: () => Promise<unknown>;
}

export function ProjectWorkspace({
  projectId,
  project,
  tab,
  setTab,
  dashboard,
  repos,
  documents,
  globalDocuments,
  scans,
  scanProfiles,
  scanTypes,
  findings,
  members,
  notifications,
  telegram,
  aiSettings,
  selectedScan,
  setSelectedScan,
  onViewScan,
  api,
  reload,
}: WorkspaceProps) {
  const tabs = ["Overview", "Sources", "Scans", "Findings", "Settings"];
  return (
    <>
      <section className="projecthero">
        <div className="projecticon large">▣</div>
        <div>
          <div className="eyebrow">Projects › {project.name}</div>
          <h1>{project.name}</h1>
          <p>Local Engineering</p>
        </div>
        <span className="pill green">● Active</span>
        <small>Only authorized sources can be scanned</small>
      </section>
      <div className="subtabs">
        {tabs.map((t) => (
          <button
            className={tab === t ? "active" : ""}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "Overview" && (
        <ProjectOverview
          dashboard={dashboard}
          repos={repos}
          scans={scans}
          findings={findings}
          members={members}
        />
      )}{" "}
      {tab === "Sources" && (
        <Sources
          projectId={projectId}
          repos={repos}
          documents={documents}
          globalDocuments={globalDocuments}
          role={project.role}
          api={api}
          reload={reload}
          setTab={setTab}
        />
      )}{" "}
      {tab === "Scans" && (
        <ProjectScans
          projectId={projectId}
          repos={repos}
          scans={scans}
          profiles={scanProfiles}
          scanTypes={scanTypes}
          role={project.role}
          api={api}
          reload={reload}
          onView={(scan) => {
            onViewScan(scan);
          }}
        />
      )}{" "}
      {tab === "Findings" && (
        <Findings
          projectId={projectId}
          findings={findings}
          scan={selectedScan}
          clearScan={() => {
            setSelectedScan(null);
            setTab("Findings");
          }}
          projectRole={project.role}
          members={members.members}
          api={api}
          reload={reload}
        />
      )}{" "}
      {tab === "Settings" && (
        <Settings
          projectId={projectId}
          project={project}
          members={members}
          notifications={notifications}
          telegram={telegram}
          aiSettings={aiSettings}
          api={api}
          reload={reload}
        />
      )}
    </>
  );
}
function ProjectOverview({
  dashboard,
  repos,
  scans,
  findings,
  members,
}: {
  dashboard: ProjectDashboard;
  repos: Repository[];
  scans: Scan[];
  findings: Finding[];
  members: ProjectMembers;
}) {
  return (
    <>
      <div className="kpis">
        <Kpi label="Sources" value={repos.length} tone="blue" />
        <Kpi label="Scans" value={scans.length} tone="cyan" />
        <Kpi label="Findings" value={findings.length} tone="orange" />
        <Kpi label="Members" value={members.members.length} tone="blue" />
      </div>
      <div className="grid2">
        <section className="card">
          <h3>Security posture</h3>
          <div className="posture">
            <div className="score">
              {findings.length ? Math.max(20, 100 - findings.length * 8) : 100}
              <small>/100</small>
            </div>
            <div>
              <b>{findings.length ? "Review required" : "Healthy baseline"}</b>
              <p>Score reflects imported local findings only.</p>
            </div>
          </div>
        </section>
        <section className="card">
          <h3>Coverage limitations</h3>
          {dashboard.limitations?.map((x: string) => (
            <div className="coverage">⚠ {x}</div>
          ))}
          <div className="coverage">
            ⓘ Public GitHub SAST and authorized fixture DAST only.
          </div>
        </section>
      </div>
    </>
  );
}
function Sources({
  projectId,
  repos,
  documents,
  globalDocuments,
  role,
  api,
  reload,
  setTab,
}: {
  projectId: string;
  repos: Repository[];
  documents: SecurityDocument[];
  globalDocuments: GlobalDocuments;
  role: Project["role"];
  api: typeof apiRequest;
  reload: () => Promise<unknown>;
  setTab: (tab: string) => void;
}) {
  const [name, setName] = useState(""),
    [url, setUrl] = useState(""),
    [branch, setBranch] = useState("main"),
    [documentTitle, setDocumentTitle] = useState(""),
    [documentUrl, setDocumentUrl] = useState(""),
    [documentScope, setDocumentScope] = useState("project"),
    [msg, setMsg] = useState("");
  const add = async () => {
    try {
      await api(`/v1/projects/${projectId}/repositories`, {
        method: "POST",
        body: JSON.stringify({ name, clone_url: url, default_branch: branch }),
      });
      setName("");
      setUrl("");
      setMsg("Repository connected and approved for this project.");
      reload();
    } catch (e: unknown) {
      setMsg(
        e instanceof Error ? e.message : "Could not connect the repository.",
      );
    }
  };
  const addDocument = async () => {
    try {
      await api(
        documentScope === "global"
          ? `/v1/security-documents`
          : `/v1/projects/${projectId}/security-documents`,
        {
          method: "POST",
          body: JSON.stringify({ title: documentTitle, url: documentUrl }),
        },
      );
      setDocumentTitle("");
      setDocumentUrl("");
      setMsg(
        documentScope === "global"
          ? "Security document added to the global AI context for every project."
          : "Security document fetched and added to this project's AI context.",
      );
      reload();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : "Could not add the document.");
    }
  };
  const removeGlobalDocument = async (id: string) => {
    try {
      await api(`/v1/security-documents/${id}`, { method: "DELETE" });
      setMsg("Global security document removed from future AI analyses.");
      reload();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : "Could not remove the document.");
    }
  };
  const removeDocument = async (id: string) => {
    try {
      await api(`/v1/projects/${projectId}/security-documents/${id}`, {
        method: "DELETE",
      });
      setMsg("Security document removed from future AI analyses.");
      reload();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : "Could not remove the document.");
    }
  };
  return (
    <>
      <div className="sectionhead">
        <div>
          <h2>Project sources</h2>
          <p>Connect or choose an authorized source for this project.</p>
        </div>
        <div className="approved">
          ▣ <b>Approved sources only</b>
          <small>Scans run only on sources authorized for this project.</small>
        </div>
      </div>
      <div className="sourcegrid">
        <section className="card source">
          <div className="sourcehead">
            <div className="sourceicon git">◆</div>
            <div>
              <h3>Git repository</h3>
              <p>Connect a public GitHub repository.</p>
            </div>
          </div>
          {role !== "VIEWER" && (
            <div className="sourceform">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Display name"
              />
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://github.com/owner/repo.git"
              />
              <div className="inline">
                <input
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="main"
                />
                <button
                  className="primary"
                  onClick={add}
                  disabled={!name || !url}
                >
                  Connect Git repository
                </button>
              </div>
            </div>
          )}
          <h4>Authorized repositories ({repos.length})</h4>
          {repos.map((r) => (
            <div className="sourceitem" key={r.id}>
              <div>◆</div>
              <span>
                <b>{r.name}</b>
                <small>
                  {r.defaultBranch} · {r.cloneUrl}
                </small>
              </span>
              <em>✓ Approved</em>
            </div>
          ))}
        </section>
        <section className="card source disabled-source">
          <div className="sourcehead">
            <div className="sourceicon ecr">⬡</div>
            <div>
              <h3>AWS ECR image</h3>
              <p>Connect your container image registry.</p>
            </div>
            <button className="primary" disabled>
              Connect ECR
            </button>
          </div>
          <div className="empty-source">
            <b>Credentials required</b>
            <p>Container-image scanning is not implemented in this build.</p>
          </div>
        </section>
      </div>
      <section className="card source" style={{ marginTop: 16 }}>
        <div className="sourcehead">
          <div className="sourceicon git">▤</div>
          <div>
            <h3>Security reference documents</h3>
            <p>
              Public guidance used as bounded reference context during AI
              false-positive review.
            </p>
          </div>
        </div>
        {role !== "VIEWER" && (
          <div className="sourceform">
            <select
              value={documentScope}
              onChange={(e) => setDocumentScope(e.target.value)}
            >
              <option value="project">This project only</option>
              {globalDocuments.canManage && (
                <option value="global">All projects and scans</option>
              )}
            </select>
            <input
              value={documentTitle}
              onChange={(e) => setDocumentTitle(e.target.value)}
              placeholder="Document title, for example OWASP SQL Injection Prevention"
            />
            <div className="inline">
              <input
                type="url"
                value={documentUrl}
                onChange={(e) => setDocumentUrl(e.target.value)}
                placeholder="https://example.org/security-guidance.pdf"
              />
              <button
                className="primary"
                onClick={addDocument}
                disabled={!documentTitle || !documentUrl}
              >
                Fetch document
              </button>
            </div>
          </div>
        )}
        <div className="alert info">
          Only public HTTPS HTML, text, Markdown, and PDF documents are
          accepted. Private addresses, credentials in URLs, non-standard ports,
          oversized responses, and unsafe content types are blocked. Global
          references are automatically supplied to AI analysis in every project.
        </div>
        <h4>
          Global AI reference documents ({globalDocuments.documents.length})
        </h4>
        {globalDocuments.documents.length ? (
          globalDocuments.documents.map((document) => (
            <div className="sourceitem" key={document.id}>
              <div>◎</div>
              <span>
                <b>{document.title}</b>
                <small>
                  Global · {document.url} · fetched{" "}
                  {new Date(document.fetchedAt).toLocaleString()}
                </small>
              </span>
              {globalDocuments.canManage && (
                <button
                  className="secondary"
                  onClick={() => removeGlobalDocument(document.id)}
                >
                  Remove globally
                </button>
              )}
            </div>
          ))
        ) : (
          <div className="empty">No global references have been added.</div>
        )}
        <h4>Project AI reference documents ({documents.length})</h4>
        {documents.length ? (
          documents.map((document) => (
            <div className="sourceitem" key={document.id}>
              <div>▤</div>
              <span>
                <b>{document.title}</b>
                <small>
                  {document.url} · fetched{" "}
                  {new Date(document.fetchedAt).toLocaleString()}
                </small>
              </span>
              {role !== "VIEWER" && (
                <button
                  className="secondary"
                  onClick={() => removeDocument(document.id)}
                >
                  Remove
                </button>
              )}
            </div>
          ))
        ) : (
          <div className="empty">
            No security reference documents have been added.
          </div>
        )}
      </section>
      <div className="nextbar">
        <span>
          {msg || "Repository scripts are never executed during SAST."}
        </span>
        <button className="primary" onClick={() => setTab("Scans")}>
          Next: configure a scan →
        </button>
      </div>
    </>
  );
}
