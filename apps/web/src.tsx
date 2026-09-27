import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
const DEMO = "00000000-0000-0000-0000-000000000001";
const Icon = ({ children }: { children: string }) => (
  <span className="ico">{children}</span>
);
function App() {
  const [user, setUser] = useState(localStorage.user || ""),
    [token, setToken] = useState(localStorage.authToken || ""),
    [projectId, setProjectId] = useState(localStorage.project || DEMO),
    [page, setPage] = useState("Dashboard"),
    [projectTab, setProjectTab] = useState("Overview"),
    [selectedScan, setSelectedScan] = useState<any>(null),
    [projects, setProjects] = useState<any[]>([]),
    [dashboard, setDashboard] = useState<any>({}),
    [scans, setScans] = useState<any[]>([]),
    [findings, setFindings] = useState<any[]>([]),
    [repos, setRepos] = useState<any[]>([]),
    [documents, setDocuments] = useState<any[]>([]),
    [globalDocuments, setGlobalDocuments] = useState<any>({
      canManage: false,
      documents: [],
    }),
    [members, setMembers] = useState<any>({ members: [], invitations: [] }),
    [integrations, setIntegrations] = useState<any[]>([]),
    [notifications, setNotifications] = useState<any>({
      preferences: {},
      notifications: [],
    }),
    [telegram, setTelegram] = useState<any>({
      configured: false,
      connected: false,
    }),
    [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [searchOpen, setSearchOpen] = useState(false),
    [notificationsOpen, setNotificationsOpen] = useState(false);
  const api = async (path: string, options: RequestInit = {}) => {
    let r = await fetch("/api" + path, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        "X-Demo-User": token,
        ...(options.headers || {}),
      },
    });
    if (!r.ok) {
      let b: any = {};
      try {
        b = await r.json();
      } catch {}
      throw Error(b.detail || r.statusText);
    }
    return r.status === 204 ? null : r.json();
  };
  const loadProjects = () => api("/v1/projects").then(setProjects);
  const loadProject = () =>
    Promise.all([
      api(`/v1/projects/${projectId}/dashboard`),
      api(`/v1/projects/${projectId}/scans`),
      api(`/v1/projects/${projectId}/findings`),
      api(`/v1/projects/${projectId}/repositories`),
      api(`/v1/projects/${projectId}/security-documents`),
      api(`/v1/security-documents`),
      api(`/v1/projects/${projectId}/members`),
      api(`/v1/projects/${projectId}/integrations`),
      api(`/v1/projects/${projectId}/notifications`),
      api(`/v1/projects/${projectId}/telegram`),
    ])
      .then(([d, s, f, r, docs, globalDocs, m, i, n, tg]) => {
        setDashboard(d);
        setScans(s);
        setFindings(f);
        setRepos(r);
        setDocuments(docs);
        setGlobalDocuments(globalDocs);
        setMembers(m);
        setIntegrations(i);
        setNotifications(n);
        setTelegram(tg);
        setLastSyncedAt(new Date());
        setError("");
      })
      .catch((e) => setError(e.message));
  const loadLiveProject = () =>
    Promise.all([
      api(`/v1/projects/${projectId}/dashboard`),
      api(`/v1/projects/${projectId}/scans`),
      api(`/v1/projects/${projectId}/findings`),
      api(`/v1/projects/${projectId}/repositories`),
      api(`/v1/projects/${projectId}/security-documents`),
      api(`/v1/security-documents`),
      api(`/v1/projects/${projectId}/members`),
      api(`/v1/projects/${projectId}/integrations`),
      api(`/v1/projects/${projectId}/notifications`),
      api(`/v1/projects/${projectId}/telegram`),
    ])
      .then(([d, s, f, r, docs, globalDocs, m, i, n, tg]) => {
        setDashboard(d);
        setScans(s);
        setFindings(f);
        setRepos(r);
        setDocuments(docs);
        setGlobalDocuments(globalDocs);
        setMembers(m);
        setIntegrations(i);
        setNotifications(n);
        setTelegram(tg);
        setSelectedScan((current: any) =>
          current
            ? s.find((scan: any) => scan.id === current.id) || current
            : null,
        );
        setLastSyncedAt(new Date());
        setError("");
      })
      .catch((e) => setError(e.message));
  useEffect(() => {
    if (user && token) {
      loadProjects();
      loadProject();
    }
  }, [user, token, projectId]);
  useEffect(() => {
    if (!user || !token) return;
    const active = scans.some((scan: any) =>
      ["QUEUED", "RUNNING"].includes(scan.status),
    );
    const timer = window.setInterval(loadLiveProject, active ? 1500 : 5000);
    const syncNow = () => {
      if (document.visibilityState === "visible") loadLiveProject();
    };
    window.addEventListener("focus", syncNow);
    document.addEventListener("visibilitychange", syncNow);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", syncNow);
      document.removeEventListener("visibilitychange", syncNow);
    };
  }, [
    user,
    token,
    projectId,
    scans.some((scan: any) => ["QUEUED", "RUNNING"].includes(scan.status)),
  ]);
  const project = projects.find((p) => String(p.id) === String(projectId)) || {
    name: "SecureHub Demo",
    role: dashboard.role,
  };
  const chooseProject = (id: string) => {
    localStorage.project = id;
    setProjectId(id);
    setPage("Project");
    setProjectTab("Overview");
    setSelectedScan(null);
  };
  const refresh = () => {
    loadProjects();
    loadProject();
  };
  const searchResults = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (query.length < 2) return [];
    const projectResults = projects
      .filter((item: any) => item.name.toLowerCase().includes(query))
      .map((item: any) => ({ type: "Project", label: item.name, item }));
    const scanResults = scans
      .filter((item: any) =>
        `${item.target} ${item.targetType} ${item.status} ${item.id}`
          .toLowerCase()
          .includes(query),
      )
      .map((item: any) => ({
        type: "Scan",
        label: `${item.targetType} scan · ${item.status}`,
        detail: item.target,
        item,
      }));
    const findingResults = findings
      .filter((item: any) =>
        `${item.title} ${item.ruleId} ${item.location} ${item.severity}`
          .toLowerCase()
          .includes(query),
      )
      .map((item: any) => ({
        type: "Finding",
        label: item.title,
        detail: `${item.severity} · ${item.location || "No location"}`,
        item,
      }));
    return [...projectResults, ...scanResults, ...findingResults].slice(0, 8);
  }, [search, projects, scans, findings]);
  const openSearchResult = (result: any) => {
    if (result.type === "Project") chooseProject(result.item.id);
    if (result.type === "Scan") {
      setSelectedScan(result.item);
      setPage("Project");
      setProjectTab("Findings");
    }
    if (result.type === "Finding") {
      const scan = scans.find(
        (item: any) => String(item.id) === String(result.item.scanId),
      );
      setSelectedScan(scan || null);
      setPage("Project");
      setProjectTab("Findings");
    }
    setSearch("");
    setSearchOpen(false);
  };
  const openNotification = async (notification: any) => {
    if (!notification.readAt) {
      await api(`/v1/projects/${projectId}/notifications/${notification.id}`, {
        method: "PATCH",
      }).catch((problem) => setError(problem.message));
    }
    const scanId = notification.link?.match(/\/scans\/([^/?#]+)/)?.[1];
    const scan = scans.find((item: any) => String(item.id) === scanId);
    if (scan) {
      setSelectedScan(scan);
      setPage("Project");
      setProjectTab("Findings");
    } else {
      setPage("Project");
      setProjectTab("Scans");
    }
    setNotificationsOpen(false);
    loadLiveProject();
  };
  const readAllNotifications = async () => {
    await api(`/v1/projects/${projectId}/notifications/read-all`, {
      method: "POST",
    }).catch((problem) => setError(problem.message));
    loadLiveProject();
  };
  const signOut = async () => {
    try {
      await api("/v1/auth/logout", { method: "POST" });
    } catch {}
    localStorage.removeItem("user");
    localStorage.removeItem("authToken");
    localStorage.removeItem("project");
    setUser("");
    setToken("");
  };
  if (!user || !token)
    return (
      <Login
        onLogin={(session) => {
          localStorage.user = session.user.email;
          localStorage.authToken = session.token;
          setUser(session.user.email);
          setToken(session.token);
        }}
      />
    );
  const nav = [
    ["Dashboard", "⌂"],
    ["Projects", "▣"],
    ["Scans", "▷"],
    ["Findings", "◇"],
    ["Policies", "✓"],
    ["Integrations", "⌁"],
    ["Reports", "▤"],
    ["Settings", "⚙"],
  ];
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span>◈</span>
          <b>
            Secure<span>Hub</span>
          </b>
          <small>Application Security</small>
        </div>
        <nav>
          {nav.map(([n, i]) => (
            <button
              key={n}
              className={page === n ? "active" : ""}
              onClick={() => setPage(n)}
            >
              <Icon>{i}</Icon>
              {n}
            </button>
          ))}
        </nav>
        <div className="sidefoot">
          <button>
            <Icon>?</Icon>Help & support
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="crumb">
            {page === "Project" ? (
              <>
                Projects <b>›</b> {project.name}
              </>
            ) : (
              page
            )}
          </div>
          <div className="topactions">
            <div className="search searchbox">
              ⌕
              <input
                value={search}
                onFocus={() => {
                  setSearchOpen(true);
                  setNotificationsOpen(false);
                }}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSearchOpen(true);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setSearchOpen(false);
                  if (event.key === "Enter" && searchResults[0])
                    openSearchResult(searchResults[0]);
                }}
                placeholder="Search projects, scans, findings…"
              />
              {searchOpen && search.trim().length >= 2 && (
                <div className="searchresults">
                  {searchResults.length ? (
                    searchResults.map((result: any) => (
                      <button
                        key={`${result.type}-${result.item.id}`}
                        onClick={() => openSearchResult(result)}
                      >
                        <span>{result.type}</span>
                        <b>{result.label}</b>
                        {result.detail && <small>{result.detail}</small>}
                      </button>
                    ))
                  ) : (
                    <div className="empty">No matching results.</div>
                  )}
                </div>
              )}
            </div>
            <div className="notificationbox">
              <button
                className="bell"
                aria-label="Notifications"
                onClick={() => {
                  setNotificationsOpen(!notificationsOpen);
                  setSearchOpen(false);
                }}
              >
                ♧
                {!!notifications.notifications?.filter((n: any) => !n.readAt)
                  .length && (
                  <em>
                    {
                      notifications.notifications.filter((n: any) => !n.readAt)
                        .length
                    }
                  </em>
                )}
              </button>
              {notificationsOpen && (
                <div className="notificationpanel">
                  <header>
                    <b>Notifications</b>
                    <button onClick={readAllNotifications}>
                      Mark all read
                    </button>
                  </header>
                  {notifications.notifications?.length ? (
                    notifications.notifications
                      .slice(0, 10)
                      .map((item: any) => (
                        <button
                          key={item.id}
                          className={item.readAt ? "" : "unread"}
                          onClick={() => openNotification(item)}
                        >
                          <b>{item.title}</b>
                          <span>{item.body}</span>
                          <small>
                            {new Date(item.createdAt).toLocaleString()}
                          </small>
                        </button>
                      ))
                  ) : (
                    <div className="empty">No notifications yet.</div>
                  )}
                </div>
              )}
            </div>
            <div className="avatar">{user[0].toUpperCase()}</div>
            <div className="identity">
              <b>{user.split("@")[0]}</b>
              <small>
                {project.role || "Member"}
                {lastSyncedAt ? " · Live" : ""}
              </small>
            </div>
            <button className="secondary" onClick={signOut}>
              Sign out
            </button>
          </div>
        </header>
        <main>
          {error && <div className="alert danger">{error}</div>}
          {page === "Dashboard" && (
            <Dashboard
              projects={projects}
              scans={scans}
              findings={findings}
              onProject={chooseProject}
              onScan={() => {
                setPage("Project");
                setProjectTab("Scans");
              }}
              onManage={() => {
                setPage("Project");
                setProjectTab("Settings");
                setSelectedScan(null);
              }}
            />
          )}
          {page === "Projects" && (
            <Projects
              projects={projects}
              api={api}
              choose={chooseProject}
              reload={loadProjects}
            />
          )}{" "}
          {page === "Project" && (
            <ProjectView
              project={project}
              tab={projectTab}
              setTab={setProjectTab}
              dashboard={dashboard}
              repos={repos}
              documents={documents}
              globalDocuments={globalDocuments}
              scans={scans}
              findings={findings}
              members={members}
              integrations={integrations}
              notifications={notifications}
              telegram={telegram}
              selectedScan={selectedScan}
              setSelectedScan={setSelectedScan}
              api={api}
              reload={loadProject}
            />
          )}{" "}
          {page === "Scans" && (
            <AllScans
              scans={scans}
              projects={projects}
              onOpen={() => {
                setPage("Project");
                setProjectTab("Scans");
                setSelectedScan(null);
              }}
              onView={(scan: any) => {
                setSelectedScan(scan);
                setPage("Project");
                setProjectTab("Findings");
              }}
            />
          )}
          {page === "Findings" && (
            <Findings
              findings={findings}
              search={search}
              role={project.role}
              members={members.members}
              api={api}
              reload={loadProject}
            />
          )}{" "}
          {page === "Policies" && <Policies />}
          {page === "Integrations" && (
            <IntegrationPage items={integrations} />
          )}{" "}
          {page === "Reports" && (
            <Reports project={project} findings={findings} scans={scans} />
          )}{" "}
          {page === "Settings" && (
            <Settings
              project={project}
              members={members}
              notifications={notifications}
              telegram={telegram}
              api={api}
              reload={loadProject}
            />
          )}
        </main>
      </div>
    </div>
  );
}
function Login({ onLogin }: { onLogin: (session: any) => void }) {
  const [email, setEmail] = useState("owner@demo.local"),
    [password, setPassword] = useState(""),
    [provider, setProvider] = useState("database"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/v1/auth/config")
      .then((r) => r.json())
      .then((x) => setProvider(x.provider))
      .catch(() => setError("Authentication service is unavailable."));
  }, []);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body = await response.json();
      if (!response.ok) throw Error(body.detail || "Sign in failed");
      onLogin(body);
    } catch (problem: any) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="login">
      <aside>
        <div className="brand big">
          <span>◈</span>
          <b>
            Secure<span>Hub</span>
          </b>
        </div>
        <h2>
          Application security
          <br />
          for your team
        </h2>
        <div className="shield">◇</div>
        <ul>
          <li>Find and fix risks faster</li>
          <li>Keep your applications secure</li>
          <li>Built for modern teams</li>
        </ul>
        <small>
          SecureHub local demo
          <br />
          Project workspace
        </small>
      </aside>
      <main>
        <div className="login-card">
          <div className="login-logo">◈</div>
          <h1>
            Secure<span>Hub</span>
          </h1>
          <p>Application security for your team</p>
          <form onSubmit={submit}>
            <h3>Continue with your organisation</h3>
            {provider === "okta" && (
              <button className="primary" type="button">
                ◈ Sign in with Okta <b>›</b>
              </button>
            )}
            {provider === "okta" && <div className="or">or</div>}
            <label>
              Email address
              <input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
              />
            </label>
            {error && <div className="alert danger">{error}</div>}
            <button
              className="primary"
              type="submit"
              disabled={busy || provider !== "database"}
            >
              {busy ? "Signing in…" : "Sign in"}
            </button>
            <small>
              ▣ Authentication provider: {provider}. Access is enforced by
              project membership.
            </small>
          </form>
        </div>
      </main>
    </div>
  );
}
function Dashboard({
  projects,
  scans,
  findings,
  onProject,
  onScan,
  onManage,
}: any) {
  const counts = (s: string) =>
      findings.filter((f: any) => f.severity === s).length,
    total = findings.length;
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Team dashboard</h1>
          <p>Overview of security health for all visible projects.</p>
        </div>
        <div className="team">
          <div className="teamlogo">♜</div>
          <span>
            My team<b>Local Engineering</b>
          </span>
          <button className="secondary" onClick={onManage}>
            Manage
          </button>
          <button className="primary" onClick={onScan}>
            Start a scan
          </button>
        </div>
      </div>
      <div className="kpis">
        <Kpi label="Total findings" value={total} tone="blue" />
        <Kpi label="Critical" value={counts("CRITICAL")} tone="red" />
        <Kpi
          label="High"
          value={counts("ERROR") + counts("HIGH")}
          tone="orange"
        />
        <Kpi
          label="Medium"
          value={counts("WARNING") + counts("MEDIUM")}
          tone="yellow"
        />
        <Kpi label="Low" value={counts("LOW") + counts("INFO")} tone="cyan" />
      </div>
      <div className="grid2">
        <section className="card severity">
          <h3>Findings by severity</h3>
          <div className="severitybody">
            <div
              className="donut"
              style={
                { "--critical": Math.max(8, counts("CRITICAL") * 10) } as any
              }
            >
              <b>{total}</b>
              <span>Findings</span>
            </div>
            <ul>
              <li>
                <i className="red" />
                Critical <b>{counts("CRITICAL")}</b>
              </li>
              <li>
                <i className="orange" />
                High <b>{counts("ERROR") + counts("HIGH")}</b>
              </li>
              <li>
                <i className="yellow" />
                Medium <b>{counts("WARNING") + counts("MEDIUM")}</b>
              </li>
              <li>
                <i className="cyan" />
                Low <b>{counts("LOW") + counts("INFO")}</b>
              </li>
            </ul>
          </div>
        </section>
        <section className="card">
          <div className="cardtitle">
            <h3>Recent scans</h3>
            <button onClick={onScan}>View all scans →</button>
          </div>
          <ScanTable scans={scans.slice(0, 5)} />
        </section>
      </div>
      <section className="card projects-card">
        <div className="cardtitle">
          <h3>Projects ({projects.length})</h3>
        </div>
        {projects.map((p: any) => (
          <button
            className="projectrow"
            key={p.id}
            onClick={() => onProject(p.id)}
          >
            <div className="projecticon">▣</div>
            <div>
              <b>{p.name}</b>
              <small>Application security workspace</small>
            </div>
            <span>
              Last scan
              <br />
              <b>
                {scans[0]
                  ? new Date(scans[0].createdAt).toLocaleDateString()
                  : "Not scanned"}
              </b>
            </span>
            <span>
              Findings
              <br />
              <b>{findings.length}</b>
            </span>
            <span className="healthy">● Active</span>
            <strong>›</strong>
          </button>
        ))}
      </section>
    </>
  );
}
const Kpi = ({ label, value, tone }: any) => (
  <section className="card kpi">
    <span>{label}</span>
    <div>
      <b>{value}</b>
      <i className={tone}>◇</i>
    </div>
    <small>{value ? "Requires review" : "No current records"}</small>
  </section>
);
function Projects({ projects, api, choose, reload }: any) {
  const [name, setName] = useState(""),
    [msg, setMsg] = useState("");
  const create = async () => {
    try {
      let p = await api("/v1/projects", {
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
      <div className="projectgrid">
        {projects.map((p: any) => (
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
function ProjectView({
  project,
  tab,
  setTab,
  dashboard,
  repos,
  documents,
  globalDocuments,
  scans,
  findings,
  members,
  integrations,
  notifications,
  telegram,
  selectedScan,
  setSelectedScan,
  api,
  reload,
}: any) {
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
          documents={documents}
          globalDocuments={globalDocuments}
          scans={scans}
          findings={findings}
          members={members}
        />
      )}{" "}
      {tab === "Sources" && (
        <Sources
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
          repos={repos}
          scans={scans}
          role={project.role}
          api={api}
          reload={reload}
          onView={(scan: any) => {
            setSelectedScan(scan);
            setTab("Findings");
          }}
        />
      )}{" "}
      {tab === "Findings" && (
        <Findings
          findings={findings}
          scan={selectedScan}
          clearScan={() => setSelectedScan(null)}
          role={project.role}
          members={members.members}
          api={api}
          reload={reload}
        />
      )}{" "}
      {tab === "Settings" && (
        <Settings
          project={project}
          members={members}
          notifications={notifications}
          telegram={telegram}
          api={api}
          reload={reload}
        />
      )}
    </>
  );
}
function ProjectOverview({ dashboard, repos, scans, findings, members }: any) {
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
  repos,
  documents,
  globalDocuments,
  role,
  api,
  reload,
  setTab,
}: any) {
  const [name, setName] = useState(""),
    [url, setUrl] = useState(""),
    [branch, setBranch] = useState("main"),
    [documentTitle, setDocumentTitle] = useState(""),
    [documentUrl, setDocumentUrl] = useState(""),
    [documentScope, setDocumentScope] = useState("project"),
    [msg, setMsg] = useState("");
  const add = async () => {
    try {
      await api(`/v1/projects/${localStorage.project || DEMO}/repositories`, {
        method: "POST",
        body: JSON.stringify({ name, clone_url: url, default_branch: branch }),
      });
      setName("");
      setUrl("");
      setMsg("Repository connected and approved for this project.");
      reload();
    } catch (e: any) {
      setMsg(e.message);
    }
  };
  const addDocument = async () => {
    try {
      await api(
        documentScope === "global"
          ? `/v1/security-documents`
          : `/v1/projects/${localStorage.project || DEMO}/security-documents`,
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
    } catch (e: any) {
      setMsg(e.message);
    }
  };
  const removeGlobalDocument = async (id: string) => {
    try {
      await api(`/v1/security-documents/${id}`, { method: "DELETE" });
      setMsg("Global security document removed from future AI analyses.");
      reload();
    } catch (e: any) {
      setMsg(e.message);
    }
  };
  const removeDocument = async (id: string) => {
    try {
      await api(
        `/v1/projects/${localStorage.project || DEMO}/security-documents/${id}`,
        { method: "DELETE" },
      );
      setMsg("Security document removed from future AI analyses.");
      reload();
    } catch (e: any) {
      setMsg(e.message);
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
          {repos.map((r: any) => (
            <div className="sourceitem">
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
          globalDocuments.documents.map((document: any) => (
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
          documents.map((document: any) => (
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
function ProjectScans({ repos, scans, role, api, reload, onView }: any) {
  const [target, setTarget] = useState(repos[0]?.id || "demo/source"),
    [type, setType] = useState("SAST"),
    [msg, setMsg] = useState("");
  const start = async () => {
    try {
      let chosen = type === "DAST" ? "http://vulnerable-web:3000" : target;
      await api(`/v1/projects/${localStorage.project || DEMO}/scans`, {
        method: "POST",
        body: JSON.stringify({ target_type: type, target: chosen }),
      });
      setMsg("Scan queued. Status and results will update automatically.");
      reload();
    } catch (e: any) {
      setMsg(e.message);
    }
  };
  return (
    <>
      <section className="card scanconfig">
        <div className="step">
          <b>1</b>
          <div>
            <h3>Select approved source</h3>
            <label className={type === "SAST" ? "choice selected" : "choice"}>
              <input
                type="radio"
                checked={type === "SAST"}
                onChange={() => setType("SAST")}
              />
              <span>◆</span>
              <div>
                <b>Git repository / demo source</b>
                <select
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                >
                  <option value="demo/source">Controlled source fixture</option>
                  {repos.map((r: any) => (
                    <option value={r.id}>
                      {r.name} — {r.defaultBranch}
                    </option>
                  ))}
                </select>
              </div>
            </label>
          </div>
        </div>
        <div className="step">
          <b>2</b>
          <div>
            <h3>Select scan type</h3>
            <div className="choices">
              <label className={type === "SAST" ? "choice selected" : "choice"}>
                <input
                  type="radio"
                  checked={type === "SAST"}
                  onChange={() => setType("SAST")}
                />
                <span>⌘</span>
                <div>
                  <b>Code scan</b>
                  <small>Analyze source code with Semgrep.</small>
                </div>
              </label>
              <label className={type === "DAST" ? "choice selected" : "choice"}>
                <input
                  type="radio"
                  checked={type === "DAST"}
                  onChange={() => setType("DAST")}
                />
                <span>◎</span>
                <div>
                  <b>Website scan</b>
                  <small>ZAP baseline against the authorized fixture.</small>
                </div>
              </label>
            </div>
          </div>
        </div>
        <div className="step">
          <b>3</b>
          <div>
            <h3>Confirm scope</h3>
            <div className="alert success">
              ✓ Approved sources only. Unapproved targets cannot be scanned.
            </div>
            <div className="alert warn">
              ⚠ Local workers are suitable for controlled demo workloads, not
              public multi-tenancy.
            </div>
          </div>
        </div>
        <div className="scanfooter">
          <span>{msg}</span>
          <button
            className="primary"
            disabled={role === "VIEWER"}
            onClick={start}
          >
            Start scan →
          </button>
        </div>
      </section>
      <section className="card">
        <h3>Scan history</h3>
        <ScanTable scans={scans} onView={onView} />
      </section>
    </>
  );
}
function ScanTable({ scans, onView }: any) {
  return (
    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Target</th>
          <th>Type</th>
          <th>Status</th>
          <th>Findings</th>
        </tr>
      </thead>
      <tbody>
        {scans.length ? (
          scans.map((s: any) => (
            <tr>
              <td>{new Date(s.createdAt).toLocaleString()}</td>
              <td className="clip">{s.target}</td>
              <td>{s.targetType}</td>
              <td>
                <span className={"status " + s.status.toLowerCase()}>
                  {s.status === "RUNNING" && <i />}
                  {s.status}
                </span>
              </td>
              <td>
                <button
                  className="linkbutton"
                  disabled={
                    !["SUCCEEDED", "INCOMPLETE", "FAILED"].includes(s.status)
                  }
                  onClick={() => onView?.(s)}
                >
                  {["SUCCEEDED", "INCOMPLETE", "FAILED"].includes(s.status)
                    ? `View results (${s.findingCount || 0}) →`
                    : "Waiting…"}
                </button>
              </td>
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan={5}>No scans have been requested.</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
function AllScans({ scans, onOpen, onView }: any) {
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
        <ScanTable scans={scans} onView={onView} />
      </section>
    </>
  );
}
function Findings({
  findings,
  search = "",
  scan = null,
  clearScan,
  role,
  members = [],
  api,
  reload,
}: any) {
  const [filter, setFilter] = useState("ALL");
  const scanFindings = scan
      ? findings.filter((f: any) => String(f.scanId) === String(scan.id))
      : findings,
    [selected, setSelected] = useState<any>(scanFindings[0]),
    searched = scanFindings.filter((f: any) =>
      (f.title + f.ruleId + f.location + (f.assignee || ""))
        .toLowerCase()
        .includes(search.toLowerCase()),
    ),
    filtered = searched.filter(
      (f: any) => filter === "ALL" || f.reviewState === filter,
    );
  useEffect(
    () =>
      setSelected(
        filtered.find((f: any) => f.id === selected?.id) || filtered[0],
      ),
    [scan?.id, findings, filter],
  );
  const exportFindings = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      projectId: localStorage.project || DEMO,
      scanId: scan?.id || null,
      reviewState: filter,
      count: filtered.length,
      findings: filtered,
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `securehub-findings-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const filters = [
    ["ALL", "All"],
    ["NEEDS_REVIEW", "Needs review"],
    ["TO_FIX", "To fix"],
    ["ACCEPTED", "Accepted"],
  ];
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Findings</h1>
          <p>Review normalized scanner evidence and remediation status.</p>
        </div>
        <button className="secondary" onClick={exportFindings}>
          Export ({filtered.length})
        </button>
      </div>
      {scan && (
        <div
          className={"alert " + (scan.status === "FAILED" ? "danger" : "info")}
        >
          <b>
            {scan.targetType} scan {scan.status.toLowerCase()} ·{" "}
            {scan.findingCount || 0} finding(s)
          </b>
          <p>
            {scan.failureReason ||
              (scan.status === "FAILED"
                ? "No diagnostic was recorded for this older failed scan. Start a new scan to capture the failure reason."
                : scan.findingCount
                  ? "Select a finding below to inspect the scanner evidence."
                  : "The scanner completed without producing normalized findings.")}
          </p>
          <button className="secondary" onClick={clearScan}>
            Show all project findings
          </button>
        </div>
      )}
      <div className="findinglayout">
        <section className="card findinglist">
          <div className="filters">
            {filters.map(([value, label]) => (
              <button
                key={value}
                className={filter === value ? "active" : ""}
                onClick={() => setFilter(value)}
              >
                {label}{" "}
                {
                  searched.filter(
                    (f: any) => value === "ALL" || f.reviewState === value,
                  ).length
                }
              </button>
            ))}
          </div>
          {filtered.length ? (
            filtered.map((f: any) => (
              <button
                className={selected?.id === f.id ? "finding active" : "finding"}
                onClick={() => setSelected(f)}
              >
                <span className={"sev " + f.severity.toLowerCase()}>
                  {f.severity}
                </span>
                <div>
                  <b>{f.title}</b>
                  <small>
                    {f.scanner} · {f.location || "No location"}
                  </small>
                </div>
                <em>{f.reviewState.replace("_", " ")}</em>
              </button>
            ))
          ) : (
            <div className="empty">
              No findings match the current project and search.
            </div>
          )}
        </section>
        <FindingDetail
          finding={selected}
          role={role}
          members={members}
          api={api}
          reload={reload}
        />
      </div>
    </>
  );
}
function FindingDetail({ finding, role, members, api, reload }: any) {
  const [analysis, setAnalysis] = useState<any>(null),
    [busy, setBusy] = useState(false),
    [problem, setProblem] = useState(""),
    [assigning, setAssigning] = useState(false),
    [assignee, setAssignee] = useState("");
  useEffect(() => {
    setAnalysis(null);
    setProblem("");
    setAssigning(false);
    setAssignee(finding?.assignee || members[0]?.email || "");
  }, [finding?.id]);
  if (!finding)
    return (
      <section className="card detail empty">
        Select a finding to review its evidence.
      </section>
    );
  const explain = async () => {
    setBusy(true);
    setProblem("");
    try {
      let r = await fetch(
        `/api/v1/projects/${localStorage.project || DEMO}/findings/${finding.id}/analysis`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Demo-User": localStorage.authToken || "",
          },
        },
      );
      let body = await r.json();
      if (!r.ok) throw Error(body.detail || r.statusText);
      setAnalysis(body);
    } catch (e: any) {
      setProblem(e.message);
    } finally {
      setBusy(false);
    }
  };
  const updateFinding = async (change: any) => {
    setBusy(true);
    setProblem("");
    try {
      await api(
        `/v1/projects/${localStorage.project || DEMO}/findings/${finding.id}`,
        { method: "PATCH", body: JSON.stringify(change) },
      );
      setAssigning(false);
      await reload();
    } catch (e: any) {
      setProblem(e.message);
    } finally {
      setBusy(false);
    }
  };
  let a = analysis?.result;
  return (
    <section className="card detail">
      <div className="detailhead">
        <div>
          <span className={"sev " + finding.severity.toLowerCase()}>
            {finding.severity}
          </span>
          <h2>{finding.title}</h2>
          <p>{finding.ruleId}</p>
        </div>
        <div>
          <button className="primary" disabled={busy} onClick={explain}>
            {busy ? "Analyzing…" : "Explain with AI"}
          </button>
          <button
            className="secondary"
            disabled={busy || role === "VIEWER"}
            onClick={() => setAssigning(!assigning)}
          >
            Assign reviewer
          </button>
        </div>
      </div>
      {assigning && (
        <div className="inline findingactions">
          <select
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
          >
            {members.map((member: any) => (
              <option key={member.id} value={member.email}>
                {member.displayName} — {member.email}
              </option>
            ))}
          </select>
          <button
            className="primary"
            disabled={!assignee || busy}
            onClick={() => updateFinding({ assignee })}
          >
            Save assignment
          </button>
        </div>
      )}
      {role !== "VIEWER" && (
        <div className="inline findingactions">
          <b>Review state:</b>
          <button
            className="secondary"
            disabled={busy || finding.reviewState === "NEEDS_REVIEW"}
            onClick={() => updateFinding({ review_state: "NEEDS_REVIEW" })}
          >
            Needs review
          </button>
          <button
            className="secondary"
            disabled={busy || finding.reviewState === "TO_FIX"}
            onClick={() => updateFinding({ review_state: "TO_FIX" })}
          >
            Mark to fix
          </button>
          <button
            className="secondary"
            disabled={busy || finding.reviewState === "ACCEPTED"}
            onClick={() => updateFinding({ review_state: "ACCEPTED" })}
          >
            Accept
          </button>
        </div>
      )}
      <div className="detailgrid">
        <section>
          <h3>Finding details</h3>
          <dl>
            <dt>Scanner</dt>
            <dd>{finding.scanner}</dd>
            <dt>Location</dt>
            <dd>{finding.location || "Not supplied"}</dd>
            <dt>Review state</dt>
            <dd>{finding.reviewState}</dd>
            <dt>Assignee</dt>
            <dd>{finding.assignee || "Unassigned"}</dd>
          </dl>
          <h4>Scanner evidence</h4>
          <pre className="evidence">
            {JSON.stringify(finding.evidence || {}, null, 2)}
          </pre>
        </section>
        <section>
          <h3>AI recommendation</h3>
          {problem && <div className="alert danger">{problem}</div>}
          {!a && (
            <div className="alert info">
              Request an evidence-bound advisory. AI cannot change code, start
              scans, or classify this finding.
            </div>
          )}
          {a && (
            <>
              <div className="alert info">
                <b>
                  {analysis.provider} · {analysis.model}
                </b>
                <br />
                {a.summary}
              </div>
              <dl>
                <dt>False-positive assessment</dt>
                <dd>{a.falsePositiveAssessment.replaceAll("_", " ")}</dd>
                <dt>Confidence</dt>
                <dd>{Math.round(a.confidence * 100)}%</dd>
                <dt>Risk</dt>
                <dd>{a.risk}</dd>
              </dl>
              <p>{a.rationale}</p>
              <h4>Remediation</h4>
              <ol>
                {a.remediation.map((x: string) => (
                  <li>{x}</li>
                ))}
              </ol>
              <h4>Verification</h4>
              <ol>
                {a.verification.map((x: string) => (
                  <li>{x}</li>
                ))}
              </ol>
              <h4>Evidence citations</h4>
              <p>{a.citations.join(", ") || "None"}</p>
              <h4>Reference documents supplied</h4>
              {a.referenceDocuments?.length ? (
                <ul>
                  {a.referenceDocuments.map((document: any) => (
                    <li key={document.id}>
                      <a href={document.url} target="_blank" rel="noreferrer">
                        {document.title}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>None</p>
              )}
              <div className="alert warn">{a.limitations.join(" ")}</div>
            </>
          )}
        </section>
      </div>
    </section>
  );
}
function Policies() {
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Policies</h1>
          <p>Controls enforced before a target can be scanned.</p>
        </div>
      </div>
      <div className="policygrid">
        <Policy
          title="Approved source policy"
          state="Enforced"
          text="Only project-registered public GitHub repositories or controlled fixtures can be scanned."
        />
        <Policy
          title="DAST target authorization"
          state="Enforced"
          text="Only the isolated vulnerable-web fixture is authorized in local mode."
        />
        <Policy
          title="Repository execution"
          state="Enforced"
          text="Install, build, test, and repository hook scripts are never executed."
        />
        <Policy
          title="Active production DAST"
          state="Disabled"
          text="Active scanning and arbitrary production targets are disabled."
        />
        <Policy
          title="AI write access"
          state="Disabled"
          text="AI tools cannot modify source, triage findings, approve targets, or start scans."
        />
        <Policy
          title="Hosted worker isolation"
          state="Required"
          text="Stronger workload and egress isolation is required before public multi-tenancy."
        />
      </div>
    </>
  );
}
const Policy = ({ title, state, text }: any) => (
  <section className="card policy">
    <span className={state === "Enforced" ? "pill green" : "pill amber"}>
      {state}
    </span>
    <h3>▣ {title}</h3>
    <p>{text}</p>
  </section>
);
function IntegrationPage({ items }: any) {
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
        {items.map((x: any) => (
          <section className="card integration">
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
            <button className="secondary" disabled={!x.configured}>
              {x.configured ? "Manage" : "Credentials required"}
            </button>
          </section>
        ))}
      </div>
      <div className="alert info">
        Run <code>./securehub configure integrations</code> to create the
        configuration file. External account authorization flows are not
        implemented yet.
      </div>
    </>
  );
}
function Reports({ project, findings, scans }: any) {
  const download = () => {
    let report = {
      generatedAt: new Date().toISOString(),
      project,
      summary: { scans: scans.length, findings: findings.length },
      findings,
    };
    let a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
    );
    a.download = `securehub-${project.name.replace(/\W+/g, "-").toLowerCase()}-report.json`;
    a.click();
  };
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Security report</h1>
          <p>Review findings, request a retest, and export a scoped report.</p>
        </div>
      </div>
      <div className="reportgrid">
        <section className="card reportsummary">
          <span className="pill green">● Review complete</span>
          <h2>Finding {findings[0]?.ruleId || "summary"}</h2>
          <p>Report for {project.name}</p>
          <div className="kpis">
            <Kpi label="Scans" value={scans.length} tone="blue" />
            <Kpi label="Findings" value={findings.length} tone="orange" />
          </div>
          <h3>Report scope</h3>
          <table>
            <tbody>
              <tr>
                <th>Project</th>
                <td>{project.name}</td>
              </tr>
              <tr>
                <th>Sources</th>
                <td>Authorized project sources</td>
              </tr>
              <tr>
                <th>Evidence</th>
                <td>Normalized finding records</td>
              </tr>
              <tr>
                <th>Format</th>
                <td>JSON export with audit timestamp</td>
              </tr>
            </tbody>
          </table>
        </section>
        <aside className="card reportactions">
          <h3>Take action</h3>
          <button className="primary" onClick={download}>
            ⇩ Export JSON report
          </button>
          <button className="secondary">↻ Request retest</button>
          <hr />
          <h3>Next steps</h3>
          <p>Verify fixes with the same scanner and comparable coverage.</p>
        </aside>
      </div>
    </>
  );
}
function Settings({
  project,
  members,
  notifications,
  telegram,
  api,
  reload,
}: any) {
  const [email, setEmail] = useState(""),
    [role, setRole] = useState("VIEWER"),
    [msg, setMsg] = useState(""),
    [prefs, setPrefs] = useState(notifications.preferences || {});
  useEffect(() => setPrefs(notifications.preferences || {}), [notifications]);
  const invite = async () => {
    try {
      let r = await api(
        `/v1/projects/${localStorage.project || DEMO}/invitations`,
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
    } catch (e: any) {
      setMsg(e.message);
    }
  };
  const save = async () => {
    try {
      await api(
        `/v1/projects/${localStorage.project || DEMO}/notification-preferences`,
        {
          method: "PUT",
          body: JSON.stringify({
            in_app: prefs.inApp ?? true,
            telegram: prefs.telegram ?? false,
            scan_completed: prefs.scanCompleted ?? true,
            high_findings: prefs.highFindings ?? true,
          }),
        },
      );
      setMsg("Notification preferences saved.");
    } catch (e: any) {
      setMsg(e.message);
    }
  };
  const connectTelegram = async () => {
    try {
      const result = await api(
        `/v1/projects/${localStorage.project || DEMO}/telegram/link`,
        { method: "POST" },
      );
      window.open(result.url, "_blank", "noopener,noreferrer");
      setMsg(
        "Telegram opened. Select Start in the bot within 10 minutes, then refresh this page.",
      );
    } catch (e: any) {
      setMsg(e.message);
    }
  };
  const disconnectTelegram = async () => {
    try {
      await api(`/v1/projects/${localStorage.project || DEMO}/telegram`, {
        method: "DELETE",
      });
      setMsg("Telegram disconnected.");
      reload();
    } catch (e: any) {
      setMsg(e.message);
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
          <h3>Members and access</h3>
          <table>
            <thead>
              <tr>
                <th>User</th>
                <th>Email</th>
                <th>Role</th>
              </tr>
            </thead>
            <tbody>
              {members.members.map((m: any) => (
                <tr>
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
          {[
            ["inApp", "In-app notifications"],
            ["scanCompleted", "Scan completion"],
            ["highFindings", "High-severity findings"],
            ["telegram", "Telegram delivery"],
          ].map(([k, l]) => (
            <label className="toggle">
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
          {notifications.notifications?.slice(0, 4).map((n: any) => (
            <div className="notification">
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
createRoot(document.getElementById("root")!).render(<App />);
