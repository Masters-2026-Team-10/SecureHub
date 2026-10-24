import { useCallback, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { IconAction } from "../../components/IconAction";
import { Modal } from "../../components/Modal";
import { useAutoDismiss } from "../../hooks/useAutoDismiss";
import { Tabs } from "../../components/Tabs";
import { projectsApi } from "../../api/endpoints/projects";
import type {
  GlobalDocuments,
  ProjectRole,
  SecurityDocument,
} from "../../types/domain";

const PROJECT_LIMIT = 10;
const GLOBAL_LIMIT = 5;

export function KnowledgeBase({
  projectId,
  role,
  documents,
  globalDocuments,
  reload,
}: {
  projectId: string;
  role: ProjectRole;
  documents: SecurityDocument[];
  globalDocuments: GlobalDocuments;
  reload: () => Promise<unknown>;
}) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("All");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [writeScope, setWriteScope] = useState("project");
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [message, setMessage] = useState("");
  useAutoDismiss(message, () => setMessage(""));
  const [messageKind, setMessageKind] = useState<"info" | "danger">("info");
  const canWriteProject = role === "OWNER" || role === "EDITOR";
  const canAdd = canWriteProject || globalDocuments.canManage;
  const savingRef = useRef(false);
  savingRef.current = saving;
  const closeForm = useCallback(() => {
    if (savingRef.current) return;
    setFormOpen(false);
  }, []);
  const globals = (globalDocuments.documents || []).map((document) => ({
    ...document,
    scope: "Global" as const,
  }));
  const projects = documents.map((document) => ({
    ...document,
    scope: "Project" as const,
  }));
  const all = [...globals, ...projects]
    .filter(
      (document) =>
        (scope === "All" || document.scope === scope) &&
        `${document.title} ${document.url} ${document.scope}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) => a.title.localeCompare(b.title));
  const add = async () => {
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      if (writeScope === "global") {
        await projectsApi.addGlobalDocument({ title, url });
      } else {
        await projectsApi.addDocument(projectId, { title, url });
      }
      setTitle("");
      setUrl("");
      setFormOpen(false);
      setMessageKind("info");
      setMessage(
        "Security reference added. The URL was fetched, not certified.",
      );
      await reload();
    } catch (error) {
      setMessageKind("danger");
      setMessage(
        error instanceof Error ? error.message : "Could not add the reference.",
      );
    } finally {
      setSaving(false);
    }
  };
  const remove = async (document: (typeof all)[number]) => {
    try {
      if (document.scope === "Global") {
        await projectsApi.removeGlobalDocument(document.id);
      } else {
        await projectsApi.removeDocument(projectId, document.id);
      }
      setMessageKind("info");
      setMessage("Reference removed from future AI analyses.");
      await reload();
    } catch (error) {
      setMessageKind("danger");
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not remove the reference.",
      );
    }
  };
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Knowledge base</h1>
          <p>Security references for advisory analysis.</p>
        </div>
        {canAdd && (
          <IconAction label="Add reference" onClick={() => setFormOpen(true)}>
            <Plus size={18} />
          </IconAction>
        )}
      </div>
      {message && !formOpen && (
        <div className={`alert ${messageKind}`} role="status">
          {message}
        </div>
      )}
      {canAdd && (
        <Modal title="New reference" open={formOpen} onClose={closeForm}>
          <div className="project-create">
            <label>
              Scope
              <select
                aria-label="Reference scope"
                value={writeScope}
                onChange={(event) => setWriteScope(event.target.value)}
              >
                {canWriteProject && (
                  <option value="project">
                    This project ({documents.length}/{PROJECT_LIMIT})
                  </option>
                )}
                {globalDocuments.canManage && (
                  <option value="global">
                    Global library ({globals.length}/{GLOBAL_LIMIT})
                  </option>
                )}
              </select>
            </label>
            <label>
              Title
              <input
                aria-label="Reference title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="OWASP SQL Injection Prevention"
              />
            </label>
            <label>
              URL
              <input
                aria-label="Reference URL"
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://example.org/security-guidance.pdf"
              />
            </label>
            <p className="field-hint">
              Public HTTPS HTML, text, Markdown, or PDF. Private addresses,
              credentials, custom ports, and uploads are not supported.
            </p>
            {message && (
              <div className={`alert ${messageKind}`} role="status">
                {message}
              </div>
            )}
            <div className="modal-actions">
              <button type="button" onClick={closeForm} disabled={saving}>
                Cancel
              </button>
              <button
                className="primary"
                type="button"
                disabled={saving || !title.trim() || !url.trim()}
                onClick={() => void add()}
              >
                {saving ? "Fetching…" : "Add reference"}
              </button>
            </div>
          </div>
        </Modal>
      )}
      <Tabs
        label="Knowledge base scope"
        tabs={["All", "Global", "Project"]}
        active={scope}
        onChange={setScope}
      />
      <section className="card">
        <div className="tabletools">
          <input
            aria-label="Search security references"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search title, URL, or scope…"
          />
          <span>{all.length} reference(s)</span>
        </div>
        <table>
          <thead>
            <tr>
              <th>Title</th>
              <th>Scope</th>
              <th>Source</th>
              <th>Fetched</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {all.map((document) => (
              <tr key={`${document.scope}-${document.id}`}>
                <td>
                  <b>{document.title}</b>
                  <small className="cellsub">Security reference</small>
                </td>
                <td>
                  <span className="pill blue">{document.scope}</span>
                </td>
                <td>
                  <a href={document.url} target="_blank" rel="noreferrer">
                    Open reference
                  </a>
                </td>
                <td>{new Date(document.fetchedAt).toLocaleString()}</td>
                <td>
                  {(document.scope === "Global"
                    ? globalDocuments.canManage
                    : canWriteProject) && (
                    <IconAction
                      label="Remove"
                      tone="danger"
                      onClick={() => void remove(document)}
                    >
                      <Trash2 size={16} />
                    </IconAction>
                  )}
                </td>
              </tr>
            ))}
            {!all.length && (
              <tr>
                <td colSpan={5}>No matching security references.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
