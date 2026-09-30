import { useState } from "react";

export function ProjectsPage({ projects, api, choose, reload }: any) {
  const [name, setName] = useState(""),
    [msg, setMsg] = useState(""),
    [filter, setFilter] = useState(""),
    [sort, setSort] = useState("name");
  const visible = [...projects]
    .filter((p: any) => `${p.name} ${p.role}`.toLowerCase().includes(filter.toLowerCase()))
    .sort((a: any, b: any) => String(a[sort] || "").localeCompare(String(b[sort] || "")));
  const create = async () => {
    try {
      const p = await api("/v1/projects", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      await reload();
      choose(p.id);
    } catch (e: any) {
      setMsg(e.message);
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
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter projects…" />
        <select value={sort} onChange={(e) => setSort(e.target.value)}><option value="name">Sort by name</option><option value="role">Sort by role</option></select>
      </div>
      <div className="projectgrid">
        {visible.map((p: any) => (
          <section
            className="card projecttile"
            key={p.id}
            onClick={() => choose(p.id)}
          >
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
            <button>Open project →</button>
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
