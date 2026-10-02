import { useState } from "react";
import { projectsApi } from "../../api/endpoints/projects";
import type { Project } from "../../types/domain";

export function ProjectsPage({
  projects,
  choose,
  reload,
}: {
  projects: Project[];
  choose: (id: string) => void;
  reload: () => Promise<unknown>;
}) {
  const [name, setName] = useState(""),
    [msg, setMsg] = useState(""),
    [filter, setFilter] = useState(""),
    [sort, setSort] = useState("name");
  const visible = [...projects]
    .filter((p) =>
      `${p.name} ${p.role}`.toLowerCase().includes(filter.toLowerCase()),
    )
    .sort((a, b) =>
      String(a[sort as "name" | "role"] || "").localeCompare(
        String(b[sort as "name" | "role"] || ""),
      ),
    );
  const create = async () => {
    try {
      const p = await projectsApi.create(name);
      await reload();
      choose(p.id);
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : "Could not create project.");
    }
  };
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Projects</h1>
          <p>Applications and services your team is authorized to scan.</p>
        </div>
        <button
          className="primary"
          onClick={() => document.getElementById("new-project")?.focus()}
        >
          + New project
        </button>
      </div>
      <div className="tabletools">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter projects…"
        />
        <select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="name">Sort by name</option>
          <option value="role">Sort by role</option>
        </select>
      </div>
      <div className="projectgrid">
        {visible.map((p) => (
          <section className="card projecttile" key={p.id}>
            <div className="projecticon">▣</div>
            <span className="pill green">● Active</span>
            <h2>{p.name}</h2>
            <p>Role: {p.role}</p>
            <hr />
            <div>
              <span>
                Sources<b>Project scoped</b>
              </span>
              <span>
                Access<b>{p.role}</b>
              </span>
            </div>
            <button type="button" onClick={() => choose(p.id)}>
              Open project →
            </button>
          </section>
        ))}
      </div>
      <section className="card form">
        <h3>Create project</h3>
        <p>
          Create an isolated workspace with its own sources, members, scans, and
          findings.
        </p>
        <div className="inline">
          <input
            id="new-project"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Project name"
          />
          <button
            className="primary"
            disabled={name.trim().length < 2}
            onClick={create}
          >
            Create project
          </button>
        </div>
        {msg && <div className="alert danger">{msg}</div>}
      </section>
    </>
  );
}
