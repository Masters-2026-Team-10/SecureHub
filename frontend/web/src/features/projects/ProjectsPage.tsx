import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  Plus,
  RefreshCw,
} from "lucide-react";
import { projectsApi } from "../../api/endpoints/projects";
import { IconAction } from "../../components/IconAction";
import { Modal } from "../../components/Modal";
import { useAutoDismiss } from "../../hooks/useAutoDismiss";
import { EmptyState } from "../../components/EmptyState";
import { ErrorAlert } from "../../components/ErrorAlert";
import { LoadingState } from "../../components/LoadingState";
import { projectRoleLabel } from "../../lib/format";
import { projectPath } from "../../routes";
import type { Project } from "../../types/domain";
import {
  PROJECT_NAME_MAX,
  PROJECT_NAME_MIN,
  filterProjects,
  paginateProjects,
  sortProjects,
  type ProjectSort,
} from "./projectList";

export function ProjectsPage({
  projects,
  status = "ready",
  choose,
  reload,
  onCreated,
}: {
  projects: Project[];
  status?: "loading" | "ready" | "error";
  choose: (id: string, options?: { created?: boolean }) => void;
  reload: () => Promise<unknown>;
  onCreated?: (project: Project) => void;
}) {
  const [params, setParams] = useSearchParams();
  const filter = params.get("q") ?? "";
  const sort: ProjectSort = params.get("sort") === "role" ? "role" : "name";
  const requestedPage = Number(params.get("page")) || 1;
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  useAutoDismiss(msg, () => setMsg(""));
  const [dialogOpen, setDialogOpen] = useState(false);
  const [restoreFocus, setRestoreFocus] = useState(true);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Project | null>(null);
  const visible = sortProjects(filterProjects(projects, filter), sort);
  const page = paginateProjects(visible, requestedPage);
  const updateParams = (next: {
    q?: string;
    sort?: ProjectSort;
    page?: number;
  }) => {
    const updated = new URLSearchParams(params);
    const query = next.q ?? filter;
    const nextSort = next.sort ?? sort;
    const nextPage =
      next.page ?? (next.q !== undefined || next.sort ? 1 : page.page);
    if (query) updated.set("q", query);
    else updated.delete("q");
    if (nextSort === "name") updated.delete("sort");
    else updated.set("sort", nextSort);
    if (nextPage > 1) updated.set("page", String(nextPage));
    else updated.delete("page");
    setParams(updated, { replace: true });
  };
  const openDialog = () => {
    setRestoreFocus(true);
    setDialogOpen(true);
  };
  const closeDialog = () => setDialogOpen(false);
  const openCreated = (project: Project) => {
    setRestoreFocus(false);
    setDialogOpen(false);
    setName("");
    choose(project.id, { created: true });
  };
  const refreshAfterCreate = async (project: Project) => {
    try {
      await reload();
      openCreated(project);
    } catch {
      setMsg("Project created; couldn't refresh the list");
    }
  };
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (creating) return;
    const trimmed = name.trim();
    if (
      trimmed.length < PROJECT_NAME_MIN ||
      trimmed.length > PROJECT_NAME_MAX
    ) {
      setMsg(
        `Project name must be between ${PROJECT_NAME_MIN} and ${PROJECT_NAME_MAX} characters.`,
      );
      return;
    }
    setCreating(true);
    setMsg("");
    try {
      const project = await projectsApi.create(trimmed);
      setCreated(project);
      onCreated?.(project);
      await refreshAfterCreate(project);
    } catch (problem: unknown) {
      setMsg(
        problem instanceof Error
          ? problem.message
          : "Could not create project.",
      );
    } finally {
      setCreating(false);
    }
  };
  const countLabel = filter.trim()
    ? `${visible.length} matching project${visible.length === 1 ? "" : "s"}`
    : `${projects.length} project${projects.length === 1 ? "" : "s"}`;
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Projects</h1>
          <p>Applications and services your team is authorized to scan.</p>
        </div>
        <IconAction label="Add project" onClick={openDialog}>
          <Plus size={18} />
        </IconAction>
      </div>
      {(params.get("notice") === "no-projects" ||
        (params.get("notice") === "select-project" && !projects.length)) && (
        <div className="alert info" role="status">
          No projects assigned. Create one to start scanning.
        </div>
      )}
      {creating && !dialogOpen && (
        <div className="alert info" role="status">
          Creating project…
        </div>
      )}
      {msg && !dialogOpen && (
        <div
          className={`alert ${msg.startsWith("Project created") ? "info" : "danger"}`}
          role="status"
        >
          {msg}
          {created && msg.startsWith("Project created") && (
            <div className="project-followup">
              <IconAction
                label="Retry refresh"
                onClick={() => void refreshAfterCreate(created)}
              >
                <RefreshCw size={18} />
              </IconAction>
              <button
                type="button"
                className="primary"
                onClick={() => openCreated(created)}
              >
                Open project
              </button>
            </div>
          )}
        </div>
      )}
      {status === "loading" && <LoadingState />}
      {status === "error" && (
        <ErrorAlert message="Could not load your projects." />
      )}
      {status === "error" && (
        <IconAction label="Retry" onClick={() => void reload()}>
          <RefreshCw size={18} />
        </IconAction>
      )}
      {status === "ready" && (
        <>
          <div className="tabletools">
            <input
              aria-label="Filter projects"
              value={filter}
              onChange={(event) => updateParams({ q: event.target.value })}
              placeholder="Filter projects…"
            />
            <select
              aria-label="Sort projects"
              value={sort}
              onChange={(event) =>
                updateParams({ sort: event.target.value as ProjectSort })
              }
            >
              <option value="name">Sort by name</option>
              <option value="role">Sort by access</option>
            </select>
            <span aria-live="polite">{countLabel}</span>
          </div>
          {!projects.length ? (
            <EmptyState>
              <p>
                No projects assigned. Use the add button above to create one.
              </p>
            </EmptyState>
          ) : !visible.length ? (
            <EmptyState>
              <p>No projects match “{filter.trim()}”.</p>
            </EmptyState>
          ) : (
            <div className="table-scroll">
              <table className="stacktable project-table">
                <thead>
                  <tr>
                    <th>Project</th>
                    <th>Your access</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {page.rows.map((project) => (
                    <tr key={project.id}>
                      <td data-label="Project">
                        <Link
                          className="project-name"
                          to={projectPath(project.id)}
                        >
                          <FolderKanban size={18} aria-hidden="true" />
                          <span>{project.name}</span>
                        </Link>
                      </td>
                      <td data-label="Your access">
                        {projectRoleLabel(project.role)}
                      </td>
                      <td data-label="Action">
                        <Link
                          className="iconbutton ghost project-open"
                          to={projectPath(project.id)}
                          aria-label={`Open ${project.name}`}
                          title={`Open ${project.name}`}
                        >
                          <ArrowUpRight size={18} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {visible.length > 0 && (
            <div className="tablepager">
              <span>
                {page.start}–{page.end} of {visible.length}
                {filter.trim() ? " matching" : ""}
                {visible.length === 1 ? " project" : " projects"}
              </span>
              <div>
                <IconAction
                  label="Previous"
                  disabled={page.page <= 1}
                  onClick={() => updateParams({ page: page.page - 1 })}
                >
                  <ChevronLeft size={18} />
                </IconAction>
                <IconAction
                  label="Next"
                  disabled={page.page >= page.pageCount}
                  onClick={() => updateParams({ page: page.page + 1 })}
                >
                  <ChevronRight size={18} />
                </IconAction>
              </div>
            </div>
          )}
        </>
      )}
      <Modal
        title="Create project"
        open={dialogOpen}
        onClose={closeDialog}
        restoreFocus={restoreFocus}
      >
        <form
          className="project-create"
          onSubmit={(event) => void create(event)}
        >
          <label>
            Project name
            <input
              aria-label="Project name"
              aria-describedby="project-name-hint"
              value={name}
              onChange={(event) => setName(event.target.value)}
              minLength={PROJECT_NAME_MIN}
              maxLength={PROJECT_NAME_MAX}
              required
              disabled={creating}
            />
          </label>
          <p id="project-name-hint" className="field-hint">
            2–120 characters. Surrounding spaces are removed. You become the
            project Owner.
          </p>
          <div className="member-note" role="note">
            Member selection is not available in this version. Add people later
            from project Settings.
          </div>
          {msg && (
            <div
              className={`alert ${msg.startsWith("Project created") ? "info" : "danger"}`}
              role="alert"
            >
              {msg}
            </div>
          )}
          {created && msg.startsWith("Project created") && (
            <div className="project-followup">
              <IconAction
                label="Retry refresh"
                onClick={() => void refreshAfterCreate(created)}
              >
                <RefreshCw size={18} />
              </IconAction>
              <button
                type="button"
                className="primary"
                onClick={() => openCreated(created)}
              >
                Open project
              </button>
            </div>
          )}
          <div className="modal-actions">
            <button type="button" onClick={closeDialog}>
              Cancel
            </button>
            <button
              className="primary"
              type="submit"
              disabled={
                creating ||
                name.trim().length < PROJECT_NAME_MIN ||
                name.trim().length > PROJECT_NAME_MAX
              }
            >
              {creating ? "Creating…" : "Create project"}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
