// Live user journey on a deployed SecureHub, signed in through the real Cognito
// sign-in form: create a project, connect a repository, add/edit/run a SAST and a
// DAST scan configuration, wait for the real scanners, triage a finding, ask the
// AI to explain it, chat with the AI, request a Telegram link, read notifications.
// With two more accounts, the Owner adds one as an Editor and one as a Viewer and
// the test checks what each role may and may not do.
// Steps use the application's API from the signed-in browser session (cookie +
// CSRF token, exactly as the web app does) and screenshot the pages that show the
// result. Each step's outcome is written to journey-log.json; secrets are not.
import fs from "node:fs";
import {
  expect,
  type Browser,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

const email = process.env.SECUREHUB_E2E_EMAIL ?? "";
const password = process.env.SECUREHUB_E2E_PASSWORD ?? "";
const repoUrl =
  process.env.LIVE_SAST_REPO ??
  "https://github.com/we45/Vulnerable-Flask-App.git";
const dastUrl = process.env.LIVE_DAST_TARGET ?? "";
// The Editor and Viewer accounts use the same password as the Owner.
const editorEmail = process.env.SECUREHUB_E2E_EDITOR_EMAIL ?? "";
const viewerEmail = process.env.SECUREHUB_E2E_VIEWER_EMAIL ?? "";
const out = process.env.LIVE_SHOTS_DIR ?? "live-shots";
const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
const log: Record<string, unknown>[] = [];
const record = (id: string, step: string, result: unknown) => {
  log.push({ id, step, result, at: new Date().toISOString() });
  fs.writeFileSync(`${out}/journey-log.json`, JSON.stringify(log, null, 2));
};

test.describe.configure({ mode: "serial" });
test.skip(
  !email || !password,
  "Set SECUREHUB_E2E_EMAIL and SECUREHUB_E2E_PASSWORD",
);

let page: Page;
let api: APIRequestContext;
let project = "";
let repository = "";
const scans: Record<string, string> = {};
const profiles: Record<string, string> = {};
let finding = "";
const members: Record<string, { page: Page; id: string }> = {};

const csrf = async () =>
  (await (await api.get("/api/v1/auth/csrf-token")).json()).csrfToken as string;
const post = async (path: string, data?: unknown) =>
  api.post(path, { headers: { "X-CSRF-Token": await csrf() }, data });
const put = async (path: string, data: unknown) =>
  api.put(path, { headers: { "X-CSRF-Token": await csrf() }, data });
const patch = async (path: string, data: unknown) =>
  api.patch(path, { headers: { "X-CSRF-Token": await csrf() }, data });
const del = async (path: string) =>
  api.delete(path, { headers: { "X-CSRF-Token": await csrf() } });

// List endpoints answer either an array or an object holding the array.
const count = (body: unknown, key: string): number => {
  if (Array.isArray(body)) return body.length;
  const value =
    (body as Record<string, unknown>)?.[key] ??
    (body as Record<string, unknown>)?.items;
  return Array.isArray(value) ? value.length : 0;
};

async function waitForScan(id: string, minutes: number) {
  const until = Date.now() + minutes * 60_000;
  for (;;) {
    const list = await (
      await api.get(`/api/v1/projects/${project}/scans`)
    ).json();
    const scan = list.find((s: { id: string }) => s.id === id);
    if (
      scan &&
      ["SUCCEEDED", "FAILED", "CANCELLED", "TIMED_OUT"].includes(scan.status)
    )
      return scan;
    if (Date.now() > until) return scan;
    await page.waitForTimeout(10_000);
  }
}

// The same CSRF-protected calls, made from another account's session.
const asMember = async (
  role: string,
  method: "post" | "patch",
  path: string,
  data?: unknown,
) => {
  const request = members[role].page.request;
  const token = (await (await request.get("/api/v1/auth/csrf-token")).json())
    .csrfToken as string;
  return request[method](path, { headers: { "X-CSRF-Token": token }, data });
};

// Before it is invited, the account is signed in but not a member: every
// project read must be refused. The Owner then invites it, and the invitation
// is accepted when the account signs in again.
async function addMember(
  browser: Browser,
  role: "EDITOR" | "VIEWER",
  memberEmail: string,
) {
  const outsider = await (await browser.newContext()).newPage();
  await signIn(outsider, memberEmail, password);
  const beforeInvite: Record<string, number> = {};
  for (const path of ["findings", "scans", "members", "dashboard"])
    beforeInvite[path] = (
      await outsider.request.get(`/api/v1/projects/${project}/${path}`)
    ).status();
  await outsider.context().close();
  const invited = await post(`/api/v1/projects/${project}/invitations`, {
    email: memberEmail,
    role,
  });
  expect(invited.status()).toBe(201);
  const memberPage = await (await browser.newContext()).newPage();
  await signIn(memberPage, memberEmail, password);
  const list = (
    await (await api.get(`/api/v1/projects/${project}/members`)).json()
  ).members as { id: string; email: string; role: string }[];
  const entry = list.find(
    (m) => m.email.toLowerCase() === memberEmail.toLowerCase(),
  );
  expect(entry?.role).toBe(role);
  members[role] = { page: memberPage, id: entry!.id };
  return beforeInvite;
}

async function signIn(target: Page, user: string, secret: string) {
  await target.goto("/");
  await target.getByLabel("Email address").fill(user);
  await target.getByLabel("Password", { exact: true }).fill(secret);
  await target.getByRole("button", { name: /Sign in/ }).click();
  await expect(target.locator("#main-content")).toBeVisible({
    timeout: 30_000,
  });
}

async function openProjectView(view: string, shot: string) {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: view, exact: true })
    .click();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${shot}.png` });
}

test("J-01 sign in through the Cognito sign-in form", async ({ browser }) => {
  page = await browser.newPage();
  await signIn(page, email, password);
  api = page.request;
  expect((await api.get("/api/v1/auth/me")).status()).toBe(200);
  record("J-01", "sign in", "signed in");
});

test("J-02 create a project", async () => {
  const name = `live-journey-${stamp}`;
  const res = await post("/api/v1/projects", { name });
  expect(res.status()).toBeLessThan(300);
  project = (await res.json()).id;
  const projects = await (await api.get("/api/v1/projects")).json();
  expect(projects.some((p: { id: string }) => p.id === project)).toBeTruthy();
  record("J-02", "create project", { name, status: res.status() });
});

test("J-03 connect a public GitHub repository", async () => {
  // As the web app does: ask GitHub for the default branch, then connect with it.
  const branch = (
    await (
      await api.get(
        `/api/v1/projects/${project}/repositories/default-branch?clone_url=${encodeURIComponent(repoUrl)}`,
      )
    ).json()
  ).defaultBranch;
  const res = await post(`/api/v1/projects/${project}/repositories`, {
    clone_url: repoUrl,
    default_branch: branch,
  });
  expect(res.status()).toBeLessThan(300);
  const body = await res.json();
  repository = body.id;
  expect(body.approved).toBeTruthy();
  record("J-03", "connect repository", {
    repository: body.name,
    defaultBranch: body.defaultBranch,
    approved: body.approved,
  });
});

test("J-04 add, edit and run a SAST scan configuration; the Semgrep scan completes", async () => {
  test.setTimeout(15 * 60_000);
  const created = await post(`/api/v1/projects/${project}/scan-profiles`, {
    scan_type: "SAST",
    name: "Live SAST",
    repository_id: repository,
  });
  expect(created.status()).toBeLessThan(300);
  profiles.SAST = (await created.json()).id;
  const edited = await put(
    `/api/v1/projects/${project}/scan-profiles/${profiles.SAST}`,
    {
      scan_type: "SAST",
      name: "Live SAST (edited)",
      repository_id: repository,
    },
  );
  expect(edited.status()).toBeLessThan(300);
  const listed = await (
    await api.get(`/api/v1/projects/${project}/scan-profiles`)
  ).json();
  expect(
    listed.some((p: { name: string }) => p.name === "Live SAST (edited)"),
  ).toBeTruthy();
  const run = await post(
    `/api/v1/projects/${project}/scan-profiles/${profiles.SAST}/run`,
  );
  expect(run.status()).toBe(202);
  scans.SAST = (await run.json()).requestId;
  const scan = await waitForScan(scans.SAST, 12);
  record("J-04", "SAST configuration added, edited, run", {
    status: scan?.status,
    findings: scan?.findingCount,
    failure: scan?.failureReason ?? null,
  });
  expect(scan?.status).toBe("SUCCEEDED");
  expect(scan?.findingCount).toBeGreaterThan(0);
});

test("J-05 findings appear and can be triaged and commented", async () => {
  const findings = await (
    await api.get(`/api/v1/projects/${project}/findings`)
  ).json();
  const list = Array.isArray(findings) ? findings : (findings.items ?? []);
  expect(list.length).toBeGreaterThan(0);
  finding = list[0].id;
  const updated = await patch(
    `/api/v1/projects/${project}/findings/${finding}`,
    { review_state: "TO_FIX", assignee: email },
  );
  expect(updated.status()).toBe(200);
  expect((await updated.json()).reviewState).toBe("TO_FIX");
  const comment = await post(
    `/api/v1/projects/${project}/findings/${finding}/comments`,
    { body: "Live journey test: triaged as To fix." },
  );
  expect(comment.status()).toBeLessThan(300);
  const bySeverity = list.reduce(
    (a: Record<string, number>, f: { severity: string }) => ({
      ...a,
      [f.severity]: (a[f.severity] ?? 0) + 1,
    }),
    {},
  );
  record("J-05", "findings triaged and commented", {
    findings: list.length,
    bySeverity,
    reviewState: "TO_FIX",
    comment: comment.status(),
  });
});

test("J-06 the AI explains a finding", async () => {
  test.setTimeout(6 * 60_000);
  const res = await post(
    `/api/v1/projects/${project}/findings/${finding}/analysis`,
  );
  expect(res.status()).toBeLessThan(300);
  let analysis: Record<string, unknown> | undefined;
  for (let i = 0; i < 30; i++) {
    const list = await (
      await api.get(
        `/api/v1/projects/${project}/analyses?finding_id=${finding}`,
      )
    ).json();
    analysis = (Array.isArray(list) ? list : (list.items ?? []))[0];
    if (
      analysis &&
      ["COMPLETED", "FAILED", "NEEDS_REVIEW"].includes(String(analysis.status))
    )
      break;
    await page.waitForTimeout(10_000);
  }
  record("J-06", "AI analysis of a finding", {
    status: analysis?.status,
    fields: analysis ? Object.keys(analysis) : [],
  });
  expect(["COMPLETED", "NEEDS_REVIEW"]).toContain(String(analysis?.status));
});

test("J-07 AI chat answers a question about the project", async () => {
  test.setTimeout(5 * 60_000);
  const res = await post(`/api/v1/projects/${project}/ai/chat`, {
    question: "Which finding should I fix first and why?",
  });
  expect(res.status()).toBeLessThan(300);
  const body = await res.json();
  const answer = String(body.answer ?? body.message ?? body.content ?? "");
  record("J-07", "AI chat", {
    status: res.status(),
    answerLength: answer.length,
  });
  expect(answer.length).toBeGreaterThan(20);
});

test("J-08 a Telegram link is issued for the project", async () => {
  const res = await post(`/api/v1/projects/${project}/telegram/link`);
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.url).toMatch(/^https:\/\/t\.me\/[A-Za-z0-9_]+\?start=/);
  // The token in the link is a one-time secret: record only that it exists.
  record("J-08", "Telegram link issued", {
    linkForm: "https://t.me/<bot>?start=<one-time token>",
    expiresInSeconds: body.expiresInSeconds,
  });
});

test("J-09 notifications, members and dashboard reflect the activity", async () => {
  const notes = await (
    await api.get(`/api/v1/projects/${project}/notifications`)
  ).json();
  const members = await (
    await api.get(`/api/v1/projects/${project}/members`)
  ).json();
  const dash = await api.get(`/api/v1/projects/${project}/dashboard`);
  expect(dash.status()).toBe(200);
  const read = await post(`/api/v1/projects/${project}/notifications/read-all`);
  record("J-09", "notifications, members, dashboard", {
    notifications: count(notes, "notifications"),
    members: count(members, "members"),
    readAll: read.status(),
  });
  expect(count(members, "members")).toBeGreaterThan(0);
  expect(read.status()).toBeLessThan(300);
});

test("J-10 the results are visible in the web app", async () => {
  // Each project has its own address in the web app.
  await page.goto(`/projects/${project}/overview`);
  await expect(page.locator("#main-content")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/j-10-overview.png` });
  await openProjectView("Scans", "j-10-scans");
  await openProjectView("Findings", "j-10-findings");
  // The triaged finding's detail shows the scanner evidence and the stored AI advisory.
  // Each finding in the list is a button named by severity, title, scanner and state.
  await page
    .locator("#main-content")
    .getByRole("button", { name: /To fix$/ })
    .first()
    .click();
  await page.waitForTimeout(1500);
  await page.screenshot({
    path: `${out}/j-10-finding-detail.png`,
    fullPage: true,
  });
  record("J-10", "results visible in the web app", "screenshots j-10-*.png");
});

test("J-11 add, edit and run a DAST scan configuration of an authorized HTTPS website; the ZAP scan completes", async () => {
  test.skip(!dastUrl, "Set LIVE_DAST_TARGET to an HTTPS test website you own");
  test.setTimeout(15 * 60_000);
  const refused = await post(`/api/v1/projects/${project}/scan-profiles`, {
    scan_type: "DAST",
    name: "No authorization",
    target_url: dastUrl,
  });
  const created = await post(`/api/v1/projects/${project}/scan-profiles`, {
    scan_type: "DAST",
    name: "Live DAST",
    target_url: dastUrl,
    authorization_confirmed: true,
  });
  expect(created.status()).toBeLessThan(300);
  profiles.DAST = (await created.json()).id;
  const edited = await put(
    `/api/v1/projects/${project}/scan-profiles/${profiles.DAST}`,
    {
      scan_type: "DAST",
      name: "Live DAST (edited)",
      target_url: dastUrl,
      authorization_confirmed: true,
    },
  );
  expect(edited.status()).toBeLessThan(300);
  const run = await post(
    `/api/v1/projects/${project}/scan-profiles/${profiles.DAST}/run`,
  );
  expect(run.status()).toBe(202);
  scans.DAST = (await run.json()).requestId;
  const scan = await waitForScan(scans.DAST, 12);
  record("J-11", "DAST configuration added, edited, run", {
    withoutAuthorization: refused.status(),
    status: scan?.status,
    findings: scan?.findingCount,
    failure: scan?.failureReason ?? null,
  });
  expect(scan?.status).toBe("SUCCEEDED");
});

test("J-13 an Editor can triage but cannot manage members", async ({
  browser,
}) => {
  test.skip(!editorEmail || !finding, "Set SECUREHUB_E2E_EDITOR_EMAIL");
  const beforeInvite = await addMember(browser, "EDITOR", editorEmail);
  const read = await members.EDITOR.page.request.get(
    `/api/v1/projects/${project}/findings`,
  );
  const triage = await asMember(
    "EDITOR",
    "patch",
    `/api/v1/projects/${project}/findings/${finding}`,
    { review_state: "NEEDS_REVIEW" },
  );
  const comment = await asMember(
    "EDITOR",
    "post",
    `/api/v1/projects/${project}/findings/${finding}/comments`,
    { body: "Live journey test: Editor comment." },
  );
  const invite = await asMember(
    "EDITOR",
    "post",
    `/api/v1/projects/${project}/invitations`,
    { email: "someone@example.com", role: "VIEWER" },
  );
  record("J-13", "Editor role", {
    notMemberYet: beforeInvite,
    readFindings: read.status(),
    triageFinding: triage.status(),
    comment: comment.status(),
    inviteMember: invite.status(),
  });
  for (const status of Object.values(beforeInvite)) expect(status).toBe(403);
  expect(read.status()).toBe(200);
  expect(triage.status()).toBe(200);
  expect(comment.status()).toBeLessThan(300);
  expect(invite.status()).toBe(403);
});

test("J-14 a Viewer can read and chat but cannot change anything", async ({
  browser,
}) => {
  test.skip(!viewerEmail || !finding, "Set SECUREHUB_E2E_VIEWER_EMAIL");
  test.setTimeout(5 * 60_000);
  const beforeInvite = await addMember(browser, "VIEWER", viewerEmail);
  const viewer = members.VIEWER.page;
  const read = await viewer.request.get(`/api/v1/projects/${project}/findings`);
  const chat = await asMember(
    "VIEWER",
    "post",
    `/api/v1/projects/${project}/ai/chat`,
    { question: "What should I prioritize?" },
  );
  const triage = await asMember(
    "VIEWER",
    "patch",
    `/api/v1/projects/${project}/findings/${finding}`,
    { review_state: "TO_FIX" },
  );
  const analysis = await asMember(
    "VIEWER",
    "post",
    `/api/v1/projects/${project}/findings/${finding}/analysis`,
  );
  const scan = await asMember(
    "VIEWER",
    "post",
    `/api/v1/projects/${project}/scan-profiles/${profiles.SAST}/run`,
  );
  const invite = await asMember(
    "VIEWER",
    "post",
    `/api/v1/projects/${project}/invitations`,
    { email: "someone@example.com", role: "VIEWER" },
  );
  // What the Viewer sees: the finding without the triage controls.
  await viewer.goto(`/projects/${project}/overview`);
  await viewer.waitForLoadState("networkidle");
  await viewer
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Findings", exact: true })
    .click();
  await viewer.waitForLoadState("networkidle");
  await viewer
    .locator("#main-content")
    .getByRole("button", { name: /Semgrep/ })
    .first()
    .click();
  await viewer.waitForTimeout(1500);
  await viewer.screenshot({
    path: `${out}/j-14-viewer-finding.png`,
    fullPage: true,
  });
  record("J-14", "Viewer role", {
    notMemberYet: beforeInvite,
    readFindings: read.status(),
    aiChat: chat.status(),
    triageFinding: triage.status(),
    requestAiAnalysis: analysis.status(),
    runScan: scan.status(),
    inviteMember: invite.status(),
  });
  for (const status of Object.values(beforeInvite)) expect(status).toBe(403);
  expect(read.status()).toBe(200);
  expect(chat.status()).toBeLessThan(300);
  for (const refused of [triage, analysis, scan, invite])
    expect(refused.status()).toBe(403);
});

// Clean-up runs even when a step failed, so no scan configuration is left behind.
test.afterAll(async () => {
  if (!api || !project) return;
  const results: number[] = [];
  for (const id of Object.values(profiles))
    results.push(
      (await del(`/api/v1/projects/${project}/scan-profiles/${id}`)).status(),
    );
  const remaining = (
    await (await api.get(`/api/v1/projects/${project}/scan-profiles`)).json()
  ).length;
  const membersRemoved: number[] = [];
  for (const { id } of Object.values(members))
    membersRemoved.push(
      (await del(`/api/v1/projects/${project}/members/${id}`)).status(),
    );
  record("J-12", "scan configurations deleted, members removed (clean-up)", {
    deleted: results,
    remaining,
    membersRemoved,
  });
});
