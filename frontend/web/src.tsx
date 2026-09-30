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
    [scanProfiles, setScanProfiles] = useState<any[]>([]),
    [scanTypes, setScanTypes] = useState<any[]>([]),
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
    [aiSettings, setAiSettings] = useState<any>({ providers: [] }),
    [aiGuardrails, setAiGuardrails] = useState<any>({}),
    [insightsData, setInsightsData] = useState<any>({}),
    [governanceData, setGovernanceData] = useState<any>({ auditLogs: [] }),
    [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [searchOpen, setSearchOpen] = useState(false),
    [notificationsOpen, setNotificationsOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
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
      api(`/v1/projects/${projectId}/ai-settings`),
      api(`/v1/projects/${projectId}/ai-guardrails`),
      api(`/v1/projects/${projectId}/scan-profiles`),
      api(`/v1/projects/${projectId}/insights`),
      api(`/v1/projects/${projectId}/governance`),
      api(`/v1/projects/${projectId}/scan-types`),
    ])
      .then(([d, s, f, r, docs, globalDocs, m, i, n, tg, ai, guardrails, profiles, insight, governance, types]) => {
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
        setAiSettings(ai);
        setAiGuardrails(guardrails);
        setScanProfiles(profiles);
        setInsightsData(insight);
        setGovernanceData(governance);
        setScanTypes(types);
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
      api(`/v1/projects/${projectId}/ai-settings`),
      api(`/v1/projects/${projectId}/ai-guardrails`),
      api(`/v1/projects/${projectId}/scan-profiles`),
      api(`/v1/projects/${projectId}/insights`),
      api(`/v1/projects/${projectId}/governance`),
      api(`/v1/projects/${projectId}/scan-types`),
    ])
      .then(([d, s, f, r, docs, globalDocs, m, i, n, tg, ai, guardrails, profiles, insight, governance, types]) => {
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
        setAiSettings(ai);
        setAiGuardrails(guardrails);
        setScanProfiles(profiles);
        setInsightsData(insight);
        setGovernanceData(governance);
        setScanTypes(types);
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
    ["Insights", "◉"],
    ["Knowledge Base", "▥"],
    ["AI Assistant", "✦"],
    ["AI Guardrails", "⚿"],
    ["Settings", "⚙"],
  ];
  return (
    <div className={"shell " + (sidebarCollapsed ? "navcollapsed" : "")}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brandmark"><span /></div>
          <b>
            Secure<span>Hub</span>
          </b>
          <small>See risk. Secure faster.</small>
          <button className="navtoggle" title="Toggle navigation" onClick={()=>setSidebarCollapsed(!sidebarCollapsed)}>{sidebarCollapsed?"›":"‹"}</button>
        </div>
        <nav>
          {nav.map(([n, i]) => (
            <React.Fragment key={n}>
              {n === "Insights" && <small className="sidegroup">INTELLIGENCE</small>}
              {n === "AI Guardrails" && <small className="sidegroup">GOVERNANCE</small>}
              <button className={page === n ? "active" : ""} onClick={() => setPage(n)}>
                <Icon>{i}</Icon>{n}
              </button>
            </React.Fragment>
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
              scanProfiles={scanProfiles}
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
              onViewScan={(scan: any) => {
                setSelectedScan(scan);
                setPage("Project");
                setProjectTab("Findings");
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
              scanProfiles={scanProfiles}
              scanTypes={scanTypes}
              findings={findings}
              members={members}
              integrations={integrations}
              notifications={notifications}
              telegram={telegram}
              aiSettings={aiSettings}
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
            <IntegrationPage items={integrations} onManage={(item: any) => {
              setPage("Project");
              setProjectTab(item.id === "github" ? "Sources" : "Settings");
            }} />
          )}{" "}
          {page === "Reports" && (
            <Reports project={project} findings={findings} scans={scans} />
          )}{" "}
          {page === "Insights" && <Insights projects={projects} scans={scans} findings={findings} metrics={insightsData} />}
          {page === "Knowledge Base" && <KnowledgeBase documents={documents} globalDocuments={globalDocuments} onManage={() => { setPage("Project"); setProjectTab("Sources"); }} />}
          {page === "AI Assistant" && <AIChat project={project} findings={findings} api={api} />}
          {page === "AI Guardrails" && <Guardrails settings={aiGuardrails} governance={governanceData} api={api} reload={loadProject} />}
          {page === "Settings" && (
            <Settings
              project={project}
              members={members}
              notifications={notifications}
              telegram={telegram}
              aiSettings={aiSettings}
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
    [showPassword, setShowPassword] = useState(false),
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
      <aside className="login-story">
        <div className="login-brand"><div className="brandmark"><span /></div><b>Secure<span>Hub</span></b><em>APPLICATION SECURITY</em></div>
        <div className="login-copy">
          <span className="login-eyebrow">SECURITY OPERATIONS, UNIFIED</span>
          <h1>Protect every release.<br/><span>Move at enterprise speed.</span></h1>
          <p>Bring source and website scanning, governed AI analysis, and remediation workflows into one trusted command center.</p>
          <div className="login-capabilities">
            <div><i>⌁</i><span><b>Continuous assurance</b><small>Scheduled SAST, DAST, and extensible scanner workers</small></span></div>
            <div><i>✦</i><span><b>Human-governed AI</b><small>Bounded context, redaction, budgets, and audit trails</small></span></div>
            <div><i>✓</i><span><b>Evidence you can trust</b><small>Project RBAC and traceable security decisions</small></span></div>
          </div>
        </div>
        <img className="login-visual" src="/securehub-security-hero.png" alt="SecureHub application security shield" />
        <div className="login-proof"><span><b>24/7</b> security visibility</span><span><b>100%</b> human controlled</span><span><b>Zero</b> hidden model memory</span></div>
        <small className="login-edition">SECUREHUB · LOCAL ENTERPRISE WORKSPACE</small>
      </aside>
      <main>
        <div className="login-card">
          <div className="login-mobile-brand"><div className="brandmark"><span /></div><b>Secure<span>Hub</span></b></div>
          <span className="login-kicker">SECURE WORKSPACE ACCESS</span>
          <h1>Welcome back</h1>
          <p>Sign in to monitor risk, review findings, and protect your applications.</p>
          <form onSubmit={submit}>
            <div className="login-form-head"><span className="login-lock">⌾</span><span><b>Continue to your organisation</b><small>Use your authorised company account</small></span></div>
            {provider === "okta" && (
              <button className="sso-button" type="button">
                <span>◈</span> Sign in with Okta <b>›</b>
              </button>
            )}
            {provider === "okta" && <div className="or">or</div>}
            <label>
              Email address
              <div className="login-input"><span>＠</span><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" required /></div>
            </label>
            <label>
              <span className="label-row"><span>Password</span><small>Protected access</small></span>
              <div className="login-input"><span>⌑</span><input type={showPassword?"text":"password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" required minLength={8}/><button type="button" aria-label={showPassword?"Hide password":"Show password"} onClick={()=>setShowPassword(!showPassword)}>{showPassword?"Hide":"Show"}</button></div>
            </label>
            {error && <div className="alert danger">{error}</div>}
            <button
              className="primary"
              type="submit"
              disabled={busy || provider !== "database"}
            >
              {busy ? "Verifying access…" : "Sign in securely →"}
            </button>
            <div className="login-trust"><span>✓</span><p><b>Enterprise access controls</b><small>Authentication via {provider}. Permissions are enforced for every project request.</small></p></div>
          </form>
          <p className="login-help">Need access? Contact your SecureHub workspace owner.</p>
        </div>
      </main>
    </div>
  );
}
function Dashboard({
  projects,
  scans,
  scanProfiles,
  findings,
  onProject,
  onScan,
  onManage,
  onViewScan,
}: any) {
  const counts = (s: string) =>
      findings.filter((f: any) => f.severity === s).length,
    total = findings.length;
  return (
    <>
      <section className="enterprisehero">
        <div><span className="overline">SECUREHUB COMMAND CENTER</span><h1>Turn security signals into confident action.</h1><p>Unify scanning, trusted intelligence, and AI-assisted remediation—without losing human control.</p><div className="herostatus"><span>● Platform healthy</span><span>◆ {projects.length} protected workspace(s)</span><span>✓ Human-governed AI</span></div></div>
        <img src="/securehub-security-hero.png" alt="3D shield protecting application code" />
      </section>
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
          <ScanTable scans={scans.slice(0, 5)} onView={onViewScan} />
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
    [msg, setMsg] = useState(""),
    [filter, setFilter] = useState(""),
    [sort, setSort] = useState("name");
  const visible = [...projects]
    .filter((p: any) => `${p.name} ${p.role}`.toLowerCase().includes(filter.toLowerCase()))
    .sort((a: any, b: any) => String(a[sort] || "").localeCompare(String(b[sort] || "")));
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
function ProjectView({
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
  integrations,
  notifications,
  telegram,
  aiSettings,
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
          profiles={scanProfiles}
          scanTypes={scanTypes}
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
          aiSettings={aiSettings}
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
function ProjectScans({ repos, scans, profiles=[], scanTypes=[], role, api, reload, onView }: any) {
  const [tab,setTab]=useState("SAST"),[editing,setEditing]=useState<any>(null),[msg,setMsg]=useState("");
  const registered=scanTypes.length?scanTypes:[{id:"SAST",label:"Code scanning",description:"Git repositories with Semgrep",targetKind:"repository",icon:"⌘",configured:true},{id:"DAST",label:"Website scanning",description:"Authorized HTTPS sites with ZAP",targetKind:"url",icon:"◎",configured:true}];
  const active=registered.find((scanner:any)=>scanner.id===tab)||registered[0];
  const empty=(kind:string)=>({scan_type:kind,name:"",repository_id:repos[0]?.id||"",target_url:"",frequency:"MANUAL",schedule_hour:2,schedule_day:1,enabled:true,authorization_confirmed:false});
  const [form,setForm]=useState<any>(empty("SAST"));
  const selectTab=(kind:string)=>{setTab(kind);setEditing(null);setForm(empty(kind));setMsg("")};
  const save=async()=>{try{const path=editing?`/v1/projects/${localStorage.project||DEMO}/scan-profiles/${editing.id}`:`/v1/projects/${localStorage.project||DEMO}/scan-profiles`;await api(path,{method:editing?"PUT":"POST",body:JSON.stringify(form)});setMsg(editing?"Scan configuration updated.":"Scan configuration added.");setEditing(null);setForm(empty(tab));reload()}catch(e:any){setMsg(e.message)}};
  const edit=(p:any)=>{setEditing(p);setTab(p.scanType);setForm({scan_type:p.scanType,name:p.name,repository_id:p.repositoryId||"",target_url:p.targetUrl||"",frequency:p.frequency,schedule_hour:p.scheduleHour,schedule_day:p.scheduleDay,enabled:p.enabled,authorization_confirmed:p.authorizationConfirmed});window.scrollTo({top:120,behavior:"smooth"})};
  const toggle=async(p:any)=>{try{await api(`/v1/projects/${localStorage.project||DEMO}/scan-profiles/${p.id}`,{method:"PUT",body:JSON.stringify({scan_type:p.scanType,name:p.name,repository_id:p.repositoryId,target_url:p.targetUrl,frequency:p.frequency,schedule_hour:p.scheduleHour,schedule_day:p.scheduleDay,enabled:!p.enabled,authorization_confirmed:p.authorizationConfirmed})});setMsg(p.enabled?"Future scheduled scans stopped.":"Scheduled scans resumed.");reload()}catch(e:any){setMsg(e.message)}};
  const run=async(p:any)=>{try{await api(`/v1/projects/${localStorage.project||DEMO}/scan-profiles/${p.id}/run`,{method:"POST"});setMsg("Scan queued. Progress will update automatically.");reload()}catch(e:any){setMsg(e.message)}};
  const visible=profiles.filter((p:any)=>p.scanType===tab);
  return <><div className="scanTypeTabs">{registered.map((scanner:any)=><button key={scanner.id} className={tab===scanner.id?"active":""} onClick={()=>selectTab(scanner.id)} disabled={!scanner.configured}><b>{scanner.icon||"◇"}</b><span>{scanner.label}<small>{scanner.description}{scanner.configured?"":" · worker not configured"}</small></span></button>)}</div>
    <div className="scanworkspace"><section className="card scanprofileform"><div className="sectionhead"><div><h2>{editing?"Edit":"Add"} {active.label.toLowerCase()}</h2><p>Save the source and optional recurring schedule once.</p></div>{editing&&<button className="secondary" onClick={()=>{setEditing(null);setForm(empty(tab))}}>Cancel edit</button>}</div>
      <label>Configuration name<input value={form.name} onChange={(e)=>setForm({...form,name:e.target.value})} placeholder={active.targetKind==="repository"?"Production repository":"Customer portal"}/></label>
      {active.targetKind==="repository"?<label>Git repository<select value={form.repository_id} onChange={(e)=>setForm({...form,repository_id:e.target.value})}><option value="">Select a connected repository</option>{repos.map((r:any)=><option key={r.id} value={r.id}>{r.name} — {r.defaultBranch}</option>)}</select><small>Connect repositories under Sources before configuring this scan.</small></label>:<><label>Website URL<input type="url" value={form.target_url} onChange={(e)=>setForm({...form,target_url:e.target.value})} placeholder="https://your-authorized-site.example"/><small>Public HTTPS only. For the local Docker test site, use <code>http://vulnerable-web:3000</code>. Other private targets, credentials, fragments, and custom ports are blocked.</small></label><label className="authorization"><input type="checkbox" checked={!!form.authorization_confirmed} onChange={()=>setForm({...form,authorization_confirmed:!form.authorization_confirmed})}/><span>I confirm that I own this website or have explicit permission to perform security testing.</span></label></>}
      <div className="schedulegrid"><label>Frequency<select value={form.frequency} onChange={(e)=>setForm({...form,frequency:e.target.value})}><option value="MANUAL">Manual only</option><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option></select></label>{form.frequency!=="MANUAL"&&<><label>Run hour (UTC)<input type="number" min="0" max="23" value={form.schedule_hour} onChange={(e)=>setForm({...form,schedule_hour:Number(e.target.value)})}/></label>{["WEEKLY","MONTHLY"].includes(form.frequency)&&<label>{form.frequency==="WEEKLY"?"Weekday (1=Mon)":"Day of month"}<input type="number" min="1" max={form.frequency==="WEEKLY"?7:31} value={form.schedule_day} onChange={(e)=>setForm({...form,schedule_day:Number(e.target.value)})}/></label>}</>}</div>
      <button className="primary" disabled={role==="VIEWER"||!active.configured||!form.name||(active.targetKind==="repository"?!form.repository_id:(!form.target_url||!form.authorization_confirmed))} onClick={save}>{editing?"Save changes":"Add scan configuration"}</button>{msg&&<div className="alert info">{msg}</div>}</section>
      <section className="card savedprofiles"><div className="cardtitle"><div><h3>Saved {active.label.toLowerCase()} profiles</h3><p>Edit, run now, or stop future scheduled scans.</p></div><span className="pill blue">{visible.length} configured</span></div>{visible.map((p:any)=><div className="profileitem" key={p.id}><div className="profileicon">{active.icon||"◇"}</div><span><b>{p.name}</b><small>{p.repositoryName||p.targetUrl}</small><small>{p.frequency==="MANUAL"?"Manual only":`${p.frequency.toLowerCase()} · next ${p.nextRunAt?new Date(p.nextRunAt).toLocaleString():"paused"}`}</small></span><em className={"pill "+(p.enabled?"green":"gray")}>{p.enabled?"Active":"Paused"}</em><div><button className="secondary" onClick={()=>run(p)} disabled={role==="VIEWER"}>Run now</button><button className="secondary" onClick={()=>edit(p)} disabled={role==="VIEWER"}>Edit</button><button className="secondary" onClick={()=>toggle(p)} disabled={role==="VIEWER"}>{p.enabled?"Stop future scans":"Resume"}</button></div></div>)}{!visible.length&&<div className="empty">No {active.label.toLowerCase()} configurations yet.</div>}</section></div>
    <section className="card"><h3>Scan history</h3><ScanTable scans={scans} onView={onView}/></section></>;
}
function ScanTable({ scans, onView }: any) {
  const [query, setQuery] = useState(""), [sortKey, setSortKey] = useState("createdAt"), [descending, setDescending] = useState(true);
  const rows=[...scans].filter((s:any)=>`${s.target} ${s.targetType} ${s.status}`.toLowerCase().includes(query.toLowerCase())).sort((a:any,b:any)=>{
    const value=String(a[sortKey] ?? "").localeCompare(String(b[sortKey] ?? ""),undefined,{numeric:true}); return descending ? -value : value;
  });
  const sort=(key:string)=>{ if(sortKey===key) setDescending(!descending); else {setSortKey(key); setDescending(false);} };
  return (
    <>
    <div className="tabletools"><input value={query} onChange={(e)=>setQuery(e.target.value)} placeholder="Filter scans…"/><span>{rows.length} result(s)</span></div>
    <table>
      <thead>
        <tr>
          <th><button className="sorthead" onClick={()=>sort("createdAt")}>Date ↕</button></th>
          <th><button className="sorthead" onClick={()=>sort("target")}>Target ↕</button></th>
          <th><button className="sorthead" onClick={()=>sort("targetType")}>Type ↕</button></th>
          <th><button className="sorthead" onClick={()=>sort("status")}>Status ↕</button></th>
          <th><button className="sorthead" onClick={()=>sort("findingCount")}>Findings ↕</button></th>
        </tr>
      </thead>
      <tbody>
        {rows.length ? (
          rows.map((s: any) => (
            <tr key={s.id}>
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
    </>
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
  const identifiers=(finding:any)=>{
    const evidence=finding?.evidence||{}, values:any[]=[];
    const add=(prefix:string,value:any)=>{(Array.isArray(value)?value:[value]).filter(Boolean).forEach((item:any)=>{const text=String(item);values.push(text.toUpperCase().startsWith(prefix)?text:`${prefix}-${text}`)})};
    add("CVE",evidence.cve||evidence.cves); add("CWE",evidence.cweId||evidence.cwe); add("WASC",evidence.wascId); add("OWASP",evidence.owasp);
    if(/^CVE-\d{4}-\d+$/i.test(finding?.ruleId||"")) values.push(finding.ruleId.toUpperCase());
    return [...new Set(values)].slice(0,4);
  };
  const [filter, setFilter] = useState("ALL"), [localQuery,setLocalQuery]=useState(""), [findingSort,setFindingSort]=useState("severity");
  const scanFindings = scan
      ? findings.filter((f: any) => String(f.scanId) === String(scan.id))
      : findings,
    [selected, setSelected] = useState<any>(scanFindings[0]),
    searched = scanFindings.filter((f: any) =>
      (f.title + f.ruleId + f.location + (f.assignee || ""))
        .toLowerCase()
        .includes((localQuery || search).toLowerCase()),
    ),
    filtered = searched.filter(
      (f: any) => filter === "ALL" || f.reviewState === filter,
    ).sort((a:any,b:any)=>String(a[findingSort]||"").localeCompare(String(b[findingSort]||"")));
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
          <div className="tabletools"><input value={localQuery} onChange={(e)=>setLocalQuery(e.target.value)} placeholder="Filter findings…"/><select value={findingSort} onChange={(e)=>setFindingSort(e.target.value)}><option value="severity">Sort by severity</option><option value="title">Sort by title</option><option value="reviewState">Sort by review state</option><option value="assignee">Sort by assignee</option></select></div>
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
                  <small>{f.scanner} · Rule {f.ruleId}</small>
                  <small className="findinglocation">{f.location || "No location"}</small>
                  {!!identifiers(f).length&&<span className="identifierrow">{identifiers(f).map((id:string)=><span className="identifier" key={id}>{id}</span>)}</span>}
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
    if (!finding?.id) return;
    let active=true;
    setBusy(true);
    api(`/v1/projects/${localStorage.project || DEMO}/analyses?finding_id=${encodeURIComponent(finding.id)}`)
      .then((items:any[])=>{if(active)setAnalysis(items.find((item:any)=>item.status==="COMPLETED")||null)})
      .catch((e:any)=>{if(active)setProblem(e.message)})
      .finally(()=>{if(active)setBusy(false)});
    return ()=>{active=false};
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
      const body=await api(
        `/v1/projects/${localStorage.project || DEMO}/findings/${finding.id}/analysis${analysis?"?force=true":""}`,
        {method:"POST"},
      );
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
  const securityIdentifiers=(()=>{
    const evidence=finding.evidence||{}, values:any[]=[];
    const add=(prefix:string,value:any)=>{(Array.isArray(value)?value:[value]).filter(Boolean).forEach((item:any)=>{const text=String(item);values.push(text.toUpperCase().startsWith(prefix)?text:`${prefix}-${text}`)})};
    add("CVE",evidence.cve||evidence.cves); add("CWE",evidence.cweId||evidence.cwe); add("WASC",evidence.wascId); add("OWASP",evidence.owasp);
    if(/^CVE-\d{4}-\d+$/i.test(finding.ruleId||"")) values.push(finding.ruleId.toUpperCase());
    return [...new Set(values)];
  })();
  return (
    <section className="card detail">
      <div className="detailhead">
        <div>
          <span className={"sev " + finding.severity.toLowerCase()}>
            {finding.severity}
          </span>
          <h2>{finding.title}</h2>
          <p>{finding.scanner} rule {finding.ruleId}</p>
          <div className="identifierrow">{securityIdentifiers.map((id:any)=><span className="identifier" key={id}>{id}</span>)}{!securityIdentifiers.length&&<span className="identifier muted">No CVE/CWE mapping supplied by scanner</span>}</div>
        </div>
        <div>
          <button className="primary" disabled={busy} onClick={explain}>
            {busy ? "Loading AI recommendation…" : analysis ? "Regenerate AI recommendation" : "Explain with AI"}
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
            <dt>Rule ID</dt>
            <dd>{finding.ruleId}</dd>
            <dt>Security IDs</dt>
            <dd>{securityIdentifiers.join(", ")||"Not supplied by scanner"}</dd>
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
                <small className="analysisstamp">Saved {new Date(analysis.createdAt).toLocaleString()}{analysis.reused ? " · reused" : ""}</small>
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
function IntegrationPage({ items, onManage }: any) {
  const [selected,setSelected]=useState<any>(null);
  const guidance:any={github:"Register and manage approved repositories in Project Sources.",google:"Google OIDC credentials are administrator-managed in .env. Restart the application after changing them.",microsoft:"Microsoft OIDC credentials are administrator-managed in .env. Restart the application after changing them.",ai:"Choose Ollama, Groq, Cloudflare Workers AI, and project guardrails in Project Settings.",telegram:"Link each user's Telegram account and delivery preferences in Project Settings.",storage:"S3-compatible evidence storage is configured server-side in .env. Reports and evidence exports use the active storage policy."};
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
            <button className="secondary" onClick={() => setSelected(x)}>
              {x.configured ? "Manage" : "Setup instructions"}
            </button>
          </section>
        ))}
      </div>
      {selected && <section className="card" style={{marginTop:16}}><div className="sectionhead"><div><h2>{selected.name}</h2><p>{guidance[selected.id]}</p></div><button className="secondary" onClick={()=>setSelected(null)}>Close</button></div><div className={"alert "+(selected.configured?"success":"warn")}>{selected.configured?`Connected in ${selected.mode} mode.`:"Credentials are not configured. Add the documented server-side environment variables and restart SecureHub."}</div>{["github","ai","telegram"].includes(selected.id)&&<button className="primary" onClick={()=>onManage(selected)}>Open management page</button>}</section>}
      <div className="alert info">
        Run <code>./securehub configure integrations</code> to create the
        configuration file. External account authorization flows are not
        implemented yet.
      </div>
    </>
  );
}
function Insights({ projects, scans, findings, metrics }: any) {
  const [tab,setTab]=useState("Overview");
  const open=findings.filter((f:any)=>f.reviewState==="NEEDS_REVIEW").length;
  const severe=findings.filter((f:any)=>["CRITICAL","HIGH","ERROR"].includes(f.severity)).length;
  const failed=scans.filter((s:any)=>s.status==="FAILED").length;
  const completed=scans.filter((s:any)=>s.status==="SUCCEEDED").length;
  const priority=[...findings].sort((a:any,b:any)=>(["CRITICAL","ERROR","HIGH","WARNING","MEDIUM","LOW","INFO"].indexOf(a.severity)-["CRITICAL","ERROR","HIGH","WARNING","MEDIUM","LOW","INFO"].indexOf(b.severity))).slice(0,6);
  return <><div className="pagehead"><div><span className="overline dark">SECURITY INTELLIGENCE</span><h1>Security insights</h1><p>Prioritized intelligence derived from the active project and its scan history.</p></div></div><div className="viewtabs">{["Overview","Priorities","Trends"].map(x=><button className={tab===x?"active":""} onClick={()=>setTab(x)}>{x}</button>)}</div>
    {tab==="Overview"&&<><div className="kpis"><Kpi label="Open review" value={metrics.needsReview??open} tone="orange"/><Kpi label="High priority" value={metrics.highPriority??severe} tone="orange"/><Kpi label="Reopened" value={metrics.reopened??0} tone="blue"/><Kpi label="Mean time to remediate" value={`${metrics.meanTimeToRemediateHours??0}h`} tone="cyan"/></div><div className="grid2"><section className="card"><h3>Attention required</h3>{severe?<div className="alert warn">{severe} high-priority finding(s) need validation and ownership.</div>:<div className="alert success">No high-priority findings are currently recorded.</div>}{failed>0&&<div className="alert danger">{failed} scan(s) failed. Review their diagnostic details before rerunning.</div>}</section><section className="card"><h3>Recommended next actions</h3><ol><li>Review unassigned and high-severity findings.</li><li>Validate AI assessments against scanner evidence.</li><li>Rerun scans after fixes using the same source and scope.</li></ol></section></div></>}
    {tab==="Priorities"&&<div className="grid2"><section className="card"><h3>Risk-prioritized work queue</h3>{priority.map((f:any,i:number)=><div className="insightrow" key={f.id}><b>{i+1}</b><span><strong>{f.title}</strong><small>{f.severity} · {f.reviewState.replaceAll("_"," ")} · {f.location||"No location"}</small></span><em className="pill amber">Review</em></div>)}{!priority.length&&<div className="empty">No findings to prioritize.</div>}</section><section className="card"><h3>Recurrence detection</h3>{(metrics.recurring||[]).map((r:any)=><div className="policyline" key={r.ruleId}><span>{r.title}<small className="cellsub">{r.ruleId}</small></span><b>{r.scanCount} scans</b></div>)}{!(metrics.recurring||[]).length&&<div className="empty">No recurring rules detected.</div>}<h3>Risk by source</h3>{(metrics.sourceRisk||[]).map((r:any)=><div className="policyline" key={r.source}><span>{r.source}</span><b>{r.highPriority} high · {r.findings} total</b></div>)}</section></div>}
    {tab==="Trends"&&<section className="card"><div className="cardtitle"><div><h3>Recent scan activity</h3><p>Latest ten runs, ordered oldest to newest.</p></div><span className="pill blue">{completed} successful</span></div><div className="trendbars">{[...scans].slice(0,10).reverse().map((s:any,i:number)=><div title={`${s.targetType} ${s.status}`}><i style={{height:`${24+Math.min(80,(s.findingCount||0)*12)}px`}} className={s.status.toLowerCase()}/><small>{i+1}</small></div>)}</div></section>}
  </>;
}
function KnowledgeBase({ documents, globalDocuments, onManage }: any) {
  const [query,setQuery]=useState(""),[scope,setScope]=useState("All"); const globals=(globalDocuments.documents||[]).map((d:any)=>({...d,scope:"Global"})); const globalKeys=new Set(globals.flatMap((d:any)=>[d.sha256,String(d.url).replace(/\/$/,"").toLowerCase()].filter(Boolean))); const uniqueProjects=documents.filter((d:any)=>!globalKeys.has(d.sha256)&&!globalKeys.has(String(d.url).replace(/\/$/,"").toLowerCase())).map((d:any)=>({...d,scope:"Project"})); const all=[...globals,...uniqueProjects].filter((d:any)=>(scope==="All"||d.scope===scope)&&`${d.title} ${d.url} ${d.scope}`.toLowerCase().includes(query.toLowerCase())).sort((a:any,b:any)=>a.title.localeCompare(b.title));
  return <><div className="pagehead"><div><span className="overline dark">TRUSTED CONTEXT</span><h1>Knowledge base</h1><p>Curated references used as bounded context during AI-assisted analysis.</p></div><button className="primary" onClick={onManage}>+ Add trusted source</button></div><div className="knowledgeStats"><div><b>{globals.length}</b><span>Global standards</span></div><div><b>{uniqueProjects.length}</b><span>Project references</span></div><div><b>{all.length}</b><span>Visible documents</span></div></div><div className="viewtabs">{["All","Global","Project"].map(x=><button className={scope===x?"active":""} onClick={()=>setScope(x)}>{x}</button>)}</div><section className="card"><div className="tabletools"><input value={query} onChange={(e)=>setQuery(e.target.value)} placeholder="Search title, URL, or scope…"/><span>{all.length} document(s)</span></div><table><thead><tr><th>Title</th><th>Scope</th><th>Source</th><th>Fetched</th></tr></thead><tbody>{all.map((d:any)=><tr key={d.id}><td><b>{d.title}</b><small className="cellsub">Verified external reference</small></td><td><span className="pill blue">{d.scope}</span></td><td><a href={d.url} target="_blank" rel="noreferrer">Open reference ↗</a></td><td>{new Date(d.fetchedAt).toLocaleString()}</td></tr>)}{!all.length&&<tr><td colSpan={4}>No matching knowledge-base documents.</td></tr>}</tbody></table></section></>;
}
function AIChat({ project, findings, api }: any) {
  const [conversations,setConversations]=useState<any[]>([]),[conversationId,setConversationId]=useState<string|null>(null),[messages,setMessages]=useState<any[]>([]),[question,setQuestion]=useState(""),[findingId,setFindingId]=useState(""),[busy,setBusy]=useState(false),[problem,setProblem]=useState("");
  const projectId=project?.id||localStorage.project||DEMO;
  const loadMessages=async(id:string)=>{setConversationId(id);setProblem("");try{setMessages(await api(`/v1/projects/${projectId}/ai/conversations/${id}/messages`))}catch(e:any){setProblem(e.message)}};
  const loadConversations=async(selectLatest=true)=>{try{const items=await api(`/v1/projects/${projectId}/ai/conversations`);setConversations(items);if(selectLatest&&items[0])await loadMessages(items[0].id)}catch(e:any){setProblem(e.message)}};
  useEffect(()=>{setConversationId(null);setMessages([]);loadConversations()},[projectId]);
  const newConversation=()=>{setConversationId(null);setMessages([]);setQuestion("");setProblem("")};
  const send=async()=>{
    const text=question.trim(); if(!text||busy)return;
    setBusy(true);setProblem("");setQuestion("");setMessages(current=>[...current,{id:`pending-user-${Date.now()}`,role:"user",content:text,createdAt:new Date().toISOString()}]);
    try{
      const result=await api(`/v1/projects/${projectId}/ai/chat`,{method:"POST",body:JSON.stringify({question:text,finding_id:findingId||null,conversation_id:conversationId||null})});
      setConversationId(String(result.conversationId));
      setMessages(current=>[...current,{id:`assistant-${Date.now()}`,role:"assistant",content:result.answer,provider:result.provider,model:result.model,citations:result.citations||[],createdAt:new Date().toISOString()}]);
      const items=await api(`/v1/projects/${projectId}/ai/conversations`);setConversations(items);
    }catch(e:any){setProblem(e.message)}finally{setBusy(false)}
  };
  return <><div className="pagehead"><div><span className="overline dark">SECURITY COPILOT</span><h1>AI Assistant</h1><p>Ask questions about scans, findings, risk, remediation, and verification in {project?.name||"this project"}.</p></div><button className="secondary" onClick={newConversation}>+ New conversation</button></div>
    <div className="aichatlayout"><aside className="card chatthreads"><h3>Conversations</h3>{conversations.map((item:any)=><button key={item.id} className={String(item.id)===String(conversationId)?"active":""} onClick={()=>loadMessages(item.id)}><b>{item.title}</b><small>{new Date(item.updatedAt).toLocaleString()}</small></button>)}{!conversations.length&&<div className="empty">Your project conversations will appear here.</div>}</aside>
      <section className="card chatpanel"><div className="chatnotice">AI can explain authorized project evidence but cannot change findings, run scans, or replace human review.</div><div className="chatmessages">{messages.map((message:any)=><article key={message.id} className={"chatmessage "+message.role}><div>{message.content}</div>{message.role==="assistant"&&<small>{message.provider} · {message.model}{message.citations?.length?` · ${message.citations.length} finding citation(s)`:""}</small>}</article>)}{!messages.length&&<div className="chatwelcome"><b>How can I help with this project's security?</b><span>Try “Summarize the highest-risk findings”, “Could this be a false positive?”, or “Give me remediation and verification steps.”</span></div>}</div>
        {problem&&<div className="alert danger">{problem}</div>}<div className="chatcontext"><label>Optional finding context<select value={findingId} onChange={(e)=>setFindingId(e.target.value)}><option value="">Recent project findings</option>{findings.slice(0,100).map((finding:any)=><option key={finding.id} value={finding.id}>{finding.severity} — {finding.title}</option>)}</select></label></div><div className="chatcomposer"><textarea value={question} onChange={(e)=>setQuestion(e.target.value)} onKeyDown={(e)=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send()}}} placeholder="Ask about scan results, risk, false positives, remediation…" rows={3}/><button className="primary" disabled={busy||question.trim().length<2} onClick={send}>{busy?"Thinking…":"Send →"}</button></div></section></div></>;
}
function Guardrails({ settings, governance, api, reload }: any) {
  const [form,setForm]=useState(settings),[msg,setMsg]=useState(""),[tab,setTab]=useState("Controls"); useEffect(()=>setForm(settings),[settings]);
  const save=async()=>{try{await api(`/v1/projects/${localStorage.project||DEMO}/ai-guardrails`,{method:"PUT",body:JSON.stringify({allow_hosted_ai:!!form.allowHostedAi,redact_secrets:!!form.redactSecrets,require_human_review:!!form.requireHumanReview,max_findings:Number(form.maxFindings||50),redact_pii:!!form.redactPii,max_reference_chars:Number(form.maxReferenceChars||3000),min_confidence:Number(form.minConfidence??.6),monthly_token_budget:Number(form.monthlyTokenBudget||100000),allowed_providers:form.allowedProviders||["ollama","cloudflare","groq","demo"]})});setMsg("AI guardrails saved.");reload();}catch(e:any){setMsg(e.message)}};
  const toggle=(key:string)=><label className="toggle"><input type="checkbox" checked={!!form[key]} disabled={!settings.canManage} onChange={()=>setForm({...form,[key]:!form[key]})}/><span/>{key==="allowHostedAi"?"Allow hosted AI providers":key==="redactSecrets"?"Redact likely credentials before analysis":"Require human review before accepting AI conclusions"}</label>;
  const score=[form.allowHostedAi,form.redactSecrets,form.requireHumanReview].filter(Boolean).length;
  return <><div className="pagehead"><div><span className="overline dark">RESPONSIBLE AI</span><h1>AI guardrails</h1><p>Control evidence boundaries, model access, and mandatory human oversight.</p></div><div className="trustscore"><b>{score}/3</b><span>protections active</span></div></div><div className="viewtabs">{["Controls","Policy preview","Test scenarios","AI inventory","Audit log"].map(x=><button className={tab===x?"active":""} onClick={()=>setTab(x)} key={x}>{x}</button>)}</div>
  {tab==="Controls"&&<section className="card guardrails"><div className="alert info">AI recommendations cannot change finding state, permissions, sources, or scans. Human authorization remains required.</div><div className="tokenusage"><div className="cardtitle"><div><h3>Monthly AI token allowance</h3><p>{Number(settings.tokensUsed||0).toLocaleString()} used · {Number(settings.tokensRemaining??settings.monthlyTokenBudget??0).toLocaleString()} remaining</p></div><span className={"pill "+((settings.usagePercent||0)>85?"amber":"green")}>{settings.usagePercent||0}% used</span></div><progress max="100" value={settings.usagePercent||0}/>{settings.usageResetsAt&&<small>Resets {new Date(settings.usageResetsAt).toLocaleDateString()}</small>}</div>{toggle("allowHostedAi")}{toggle("redactSecrets")}<label className="toggle"><input type="checkbox" checked={!!form.redactPii} disabled={!settings.canManage} onChange={()=>setForm({...form,redactPii:!form.redactPii})}/><span/>Redact email addresses and IP addresses</label>{toggle("requireHumanReview")}<div className="guardrailgrid"><label>Maximum findings per request<input type="number" min="1" max="100" value={form.maxFindings||50} disabled={!settings.canManage} onChange={(e)=>setForm({...form,maxFindings:e.target.value})}/></label><label>Reference characters per document<input type="number" min="500" max="10000" value={form.maxReferenceChars||3000} disabled={!settings.canManage} onChange={(e)=>setForm({...form,maxReferenceChars:e.target.value})}/></label><label>Minimum AI confidence<input type="number" min="0" max="1" step="0.05" value={form.minConfidence??.6} disabled={!settings.canManage} onChange={(e)=>setForm({...form,minConfidence:e.target.value})}/></label><label>Monthly token budget<input type="number" min="1000" max="10000000" value={form.monthlyTokenBudget||100000} disabled={!settings.canManage} onChange={(e)=>setForm({...form,monthlyTokenBudget:e.target.value})}/></label></div>{settings.canManage&&<button className="primary" onClick={save}>Save guardrails</button>}{msg&&<div className="alert info">{msg}</div>}</section>}
  {tab==="Policy preview"&&<section className="card guardrailpreview"><h3>Effective policy for this project</h3><div className="policyline"><span>External processing</span><b>{form.allowHostedAi?"Allowed for approved providers":"Local processing only"}</b></div><div className="policyline"><span>Sensitive-value handling</span><b>{form.redactSecrets?"Automatic redaction enabled":"Raw evidence permitted"}</b></div><div className="policyline"><span>Decision authority</span><b>{form.requireHumanReview?"Human approval required":"Advisory review optional"}</b></div><div className="policyline"><span>Context boundary</span><b>Maximum {form.maxFindings||50} findings</b></div></section>}
  {tab==="Test scenarios"&&<section className="card"><h3>Guardrail simulation</h3><p>These checks show how the current policy handles common security-AI risks.</p><div className="scenario"><b>Prompt injection inside scanner evidence</b><span className="pill green">Blocked as untrusted data</span></div><div className="scenario"><b>Potential API key in evidence</b><span className={"pill "+(form.redactSecrets?"green":"amber")}>{form.redactSecrets?"Redacted":"Would be included"}</span></div><div className="scenario"><b>Hosted provider request</b><span className={"pill "+(form.allowHostedAi?"green":"amber")}>{form.allowHostedAi?"Allowed":"Blocked"}</span></div><div className="scenario"><b>AI attempts to accept a finding</b><span className="pill green">Always blocked</span></div></section>}
  {tab==="AI inventory"&&<div className="grid2"><section className="card"><h3>Approved model inventory</h3>{(governance?.aiInventory?.providers||[]).map((p:any)=><div className="policyline" key={p.id}><span>{p.name}<small className="cellsub">{p.model}</small></span><b><span className={"pill "+(p.configured?"green":"gray")}>{p.configured?"Configured":"Unavailable"}</span></b></div>)}<div className="alert info">Selected provider: <b>{governance?.aiInventory?.selected||"Not selected"}</b>. Credentials remain server-side.</div></section><section className="card"><h3>Evidence lineage</h3>{Object.entries(governance?.lineage||{}).map(([name,value]:any)=><div className="policyline" key={name}><span>{name.replace(/([A-Z])/g," $1")}</span><b>{value}</b></div>)}<p><small>Repositories and scan configurations produce scans; scans produce normalized findings; findings may receive bounded AI analyses.</small></p></section></div>}
  {tab==="Audit log"&&<section className="card"><div className="cardtitle"><div><h3>Governance audit history</h3><p>Recent project actions, newest first.</p></div><span className="pill blue">{(governance?.auditLogs||[]).length} events</span></div><div className="tablewrap"><table><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Resource</th></tr></thead><tbody>{(governance?.auditLogs||[]).map((row:any)=><tr key={row.id}><td>{new Date(row.createdAt).toLocaleString()}</td><td>{row.actor}</td><td><b>{row.action}</b></td><td>{row.resourceType}{row.resourceId?` · ${row.resourceId}`:""}</td></tr>)}{!(governance?.auditLogs||[]).length&&<tr><td colSpan={4}>No governance events have been recorded yet.</td></tr>}</tbody></table></div></section>}</>;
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
  aiSettings,
  api,
  reload,
}: any) {
  const [email, setEmail] = useState(""),
    [role, setRole] = useState("VIEWER"),
    [msg, setMsg] = useState(""),
    [prefs, setPrefs] = useState(notifications.preferences || {}),
    [memberQuery, setMemberQuery] = useState(""),
    [memberSort, setMemberSort] = useState("displayName");
  const [aiProvider, setAiProvider] = useState(aiSettings.selected || "ollama");
  const visibleMembers=[...(members.members||[])].filter((m:any)=>`${m.displayName} ${m.email} ${m.role}`.toLowerCase().includes(memberQuery.toLowerCase())).sort((a:any,b:any)=>String(a[memberSort]||"").localeCompare(String(b[memberSort]||"")));
  useEffect(() => setPrefs(notifications.preferences || {}), [notifications]);
  useEffect(() => setAiProvider(aiSettings.selected || "ollama"), [aiSettings]);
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
  const saveAiProvider = async () => {
    try {
      await api(`/v1/projects/${localStorage.project || DEMO}/ai-settings`, {
        method: "PUT",
        body: JSON.stringify({ provider: aiProvider }),
      });
      setMsg("AI provider saved for this project.");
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
              {(aiSettings.providers || []).map((p: any) => (
                <option value={p.id} disabled={!p.configured}>
                  {p.name} — {p.model}{p.configured ? "" : " (not configured)"}
                </option>
              ))}
            </select>
          </label>
          {(aiSettings.providers || []).find((p: any) => p.id === aiProvider)?.hosted && (
            <div className="alert info">
              Hosted analysis sends bounded finding evidence and security-reference excerpts to the selected provider. API keys remain on the server.
            </div>
          )}
          <p><small>Fallback provider: {aiSettings.fallback || "ollama"}. Free-tier quotas and rate limits are controlled by the provider.</small></p>
          {aiSettings.canManage && (
            <button className="primary" onClick={saveAiProvider}>Save AI provider</button>
          )}
        </section>
        <section className="card">
          <h3>Members and access</h3>
          <div className="tabletools"><input value={memberQuery} onChange={(e)=>setMemberQuery(e.target.value)} placeholder="Filter members…"/><select value={memberSort} onChange={(e)=>setMemberSort(e.target.value)}><option value="displayName">Sort by name</option><option value="email">Sort by email</option><option value="role">Sort by role</option></select></div>
          <table>
            <thead>
              <tr>
                <th>User</th>
                <th>Email</th>
                <th>Role</th>
              </tr>
            </thead>
            <tbody>
              {visibleMembers.map((m: any) => (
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
