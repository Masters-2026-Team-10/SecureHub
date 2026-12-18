// Live security and feature checks of a deployed SecureHub, signed in through
// the real Cognito sign-in form (MFA optional for the test account).
// The account comes from the environment and is never printed.
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

const base = process.env.SECUREHUB_LIVE_URL ?? "";
const email = process.env.SECUREHUB_E2E_EMAIL ?? "";
const password = process.env.SECUREHUB_E2E_PASSWORD ?? "";
const shots = process.env.LIVE_SHOTS_DIR ?? "live-shots";

test.describe.configure({ mode: "serial" });

test("LIVE-01 HTTP is redirected to HTTPS", async ({ request }) => {
  const res = await request.get(base.replace("https://", "http://") + "/", {
    maxRedirects: 0,
  });
  expect([301, 308]).toContain(res.status());
  expect(res.headers()["location"]).toMatch(/^https:\/\//);
});

test("LIVE-02 security headers on the web app", async ({ request }) => {
  const h = (await request.get("/")).headers();
  expect(h["strict-transport-security"]).toContain("max-age=31536000");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("no-referrer");
  expect(h["server"] ?? "").not.toMatch(/\d/);
});

test("LIVE-03 the API needs a session", async ({ request }) => {
  expect((await request.get("/api/v1/auth/config")).ok()).toBeTruthy();
  expect((await request.get("/api/v1/auth/me")).status()).toBe(401);
  expect((await request.get("/api/v1/projects")).status()).toBe(401);
});

test("LIVE-04 internal scanner and service routes refuse callers without the service credential", async ({
  request,
}) => {
  const claim = await request.post(
    "/api/internal/scanner-jobs/00000000-0000-0000-0000-000000000000/claim",
    { data: { workerId: "live-test", scanType: "SAST" } },
  );
  expect(claim.status()).toBe(403);
  const telegram = await request.post(
    "/api/internal/scans/projects/x/telegram",
    { data: { user_id: "x", repository_url: "https://github.com/a/b" } },
  );
  expect(telegram.status()).toBe(403);
  // Observation, not a failure: a malformed body gets 422 with the field names
  // before the credential is checked, because /api/internal/ is reachable publicly.
  const malformed = await request.post(
    "/api/internal/scanner-jobs/00000000-0000-0000-0000-000000000000/claim",
    { data: {} },
  );
  test.info().annotations.push({
    type: "observation",
    description: `malformed internal request answered ${malformed.status()}`,
  });
});

let page: Page;
let api: APIRequestContext;

test("LIVE-05 sign in through the Cognito sign-in form", async ({
  browser,
}) => {
  test.skip(
    !email || !password,
    "Set SECUREHUB_E2E_EMAIL and SECUREHUB_E2E_PASSWORD",
  );
  page = await browser.newPage();
  await page.goto("/");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await expect(page.locator("#main-content")).toBeVisible({ timeout: 30_000 });
  api = page.request;
  const me = await api.get("/api/v1/auth/me");
  expect(me.status()).toBe(200);
  await page.screenshot({ path: `${shots}/live-05-signed-in.png` });
});

test("LIVE-14 the session cookie is Secure, HttpOnly and SameSite", async () => {
  test.skip(!page, "not signed in");
  const session = (await page.context().cookies()).find(
    (c) => c.name === "securehub_session",
  );
  expect(session).toBeDefined();
  expect(session!.secure).toBe(true);
  expect(session!.httpOnly).toBe(true);
  expect(["Lax", "Strict"]).toContain(session!.sameSite);
  test.info().annotations.push({
    type: "observation",
    description: `securehub_session: Secure=${session!.secure} HttpOnly=${session!.httpOnly} SameSite=${session!.sameSite}`,
  });
});

const views: [string, string][] = [
  ["LIVE-06", "Overview"],
  ["LIVE-07", "Projects"],
  ["LIVE-08", "Scans"],
  ["LIVE-09", "Findings"],
  ["LIVE-10", "Settings"],
];
for (const [id, view] of views) {
  test(`${id} ${view} page loads with no server error`, async () => {
    test.skip(!page, "not signed in");
    const failed: string[] = [];
    const watch = (r: { url(): string; status(): number }) => {
      if (r.url().includes("/api/") && r.status() >= 500)
        failed.push(`${r.status()} ${new URL(r.url()).pathname}`);
    };
    page.on("response", watch);
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: view, exact: true })
      .click();
    // Wait for the new view itself, not just network idle: views are lazy-loaded.
    if (view === "Overview")
      await expect(
        page.locator("#main-content").getByText(/project overview/i),
      ).toBeVisible();
    else
      await expect(page.locator("#main-content h1").first()).toHaveText(view);
    await page.waitForLoadState("networkidle");
    await page.screenshot({
      path: `${shots}/${id.toLowerCase()}-${view.toLowerCase()}.png`,
    });
    page.off("response", watch);
    expect(failed).toEqual([]);
  });
}

test("LIVE-11 an unsafe request without the CSRF token is refused", async () => {
  test.skip(!page, "not signed in");
  const res = await api.post("/api/v1/auth/logout");
  expect(res.status()).toBe(403);
  expect((await api.get("/api/v1/auth/me")).status()).toBe(200);
});

test("LIVE-12 a DAST scan of a private address is refused (SSRF guard)", async () => {
  test.skip(!page, "not signed in");
  const projects = await (await api.get("/api/v1/projects")).json();
  const list = Array.isArray(projects)
    ? projects
    : (projects.items ?? projects.projects ?? []);
  test.skip(!list.length, "the test account has no project");
  const csrf = (await (await api.get("/api/v1/auth/csrf-token")).json())
    .csrfToken;
  const res = await api.post(`/api/v1/projects/${list[0].id}/scans`, {
    headers: { "X-CSRF-Token": csrf },
    data: { target_type: "DAST", target: "http://127.0.0.1" },
  });
  expect(res.status()).toBe(400);
});

test("LIVE-13 sign out ends the session", async () => {
  test.skip(!page, "not signed in");
  const csrf = (await (await api.get("/api/v1/auth/csrf-token")).json())
    .csrfToken;
  expect(
    (
      await api.post("/api/v1/auth/logout", {
        headers: { "X-CSRF-Token": csrf },
      })
    ).ok(),
  ).toBeTruthy();
  expect((await api.get("/api/v1/auth/me")).status()).toBe(401);
});
