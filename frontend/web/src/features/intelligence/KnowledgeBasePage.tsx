import { useState } from "react";
import { Tabs } from "../../components/Tabs";
import type { GlobalDocuments, SecurityDocument } from "../../types/domain";

export function KnowledgeBase({
  documents,
  globalDocuments,
  onManage,
}: {
  documents: SecurityDocument[];
  globalDocuments: GlobalDocuments;
  onManage: () => void;
}) {
  const [query, setQuery] = useState(""),
    [scope, setScope] = useState("All");
  const globals = (globalDocuments.documents || []).map((d) => ({
    ...d,
    scope: "Global",
  }));
  const globalKeys = new Set(
    globals.flatMap((d) =>
      [d.sha256, String(d.url).replace(/\/$/, "").toLowerCase()].filter(
        Boolean,
      ),
    ),
  );
  const uniqueProjects = documents
    .filter(
      (d) =>
        !globalKeys.has(d.sha256) &&
        !globalKeys.has(String(d.url).replace(/\/$/, "").toLowerCase()),
    )
    .map((d) => ({ ...d, scope: "Project" }));
  const all = [...globals, ...uniqueProjects]
    .filter(
      (d) =>
        (scope === "All" || d.scope === scope) &&
        `${d.title} ${d.url} ${d.scope}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) => a.title.localeCompare(b.title));
  return (
    <>
      <div className="pagehead">
        <div>
          <span className="overline dark">TRUSTED CONTEXT</span>
          <h1>Knowledge base</h1>
          <p>
            Curated references used as bounded context during AI-assisted
            analysis.
          </p>
        </div>
        <button className="primary" onClick={onManage}>
          + Add trusted source
        </button>
      </div>
      <div className="knowledgeStats">
        <div>
          <b>{globals.length}</b>
          <span>Global standards</span>
        </div>
        <div>
          <b>{uniqueProjects.length}</b>
          <span>Project references</span>
        </div>
        <div>
          <b>{all.length}</b>
          <span>Visible documents</span>
        </div>
      </div>
      <Tabs
        label="Knowledge base scope"
        tabs={["All", "Global", "Project"]}
        active={scope}
        onChange={setScope}
      />
      <section className="card">
        <div className="tabletools">
          <input
            aria-label="Search knowledge base"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search title, URL, or scope…"
          />
          <span>{all.length} document(s)</span>
        </div>
        <table>
          <thead>
            <tr>
              <th>Title</th>
              <th>Scope</th>
              <th>Source</th>
              <th>Fetched</th>
            </tr>
          </thead>
          <tbody>
            {all.map((d) => (
              <tr key={d.id}>
                <td>
                  <b>{d.title}</b>
                  <small className="cellsub">Verified external reference</small>
                </td>
                <td>
                  <span className="pill blue">{d.scope}</span>
                </td>
                <td>
                  <a href={d.url} target="_blank" rel="noreferrer">
                    Open reference ↗
                  </a>
                </td>
                <td>{new Date(d.fetchedAt).toLocaleString()}</td>
              </tr>
            ))}
            {!all.length && (
              <tr>
                <td colSpan={4}>No matching knowledge-base documents.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
