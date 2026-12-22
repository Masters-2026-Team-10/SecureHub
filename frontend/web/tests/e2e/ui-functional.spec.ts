import { expect, test, type BrowserContext, type Page } from "@playwright/test";

declare const process: { env: Record<string, string | undefined> };

// UI behaviour in a real browser: forms, validation, loading states, toasts,
// status polling and keyboard use. Runs against the local stack like
// performance.spec.ts. The scan lifecycle is served by page.route() so the
// test does not depend on a scanner finishing; everything else uses the API.
const email = process.env.SECUREHUB_E2E_EMAIL;
const password = process.env.SECUREHUB_E2E_PASSWORD;

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Email address").fill(email ?? "");
  await page.getByLabel("Password", { exact: true }).fill(password ?? "");
  await page.getByRole("button", { name: /Sign in/ }).click();
  await page.waitForURL(/\/projects\/[^/]+\/overview/);
}

const toasts = (page: Page) =>
  page.getByRole("region", { name: "Notifications" });

test.describe("UI behaviour (signed in)", () => {
  test.skip(
    !email || !password,
    "Set SECUREHUB_E2E_EMAIL and SECUREHUB_E2E_PASSWORD (local stack required)",
  );
  test.describe.configure({ mode: "serial" });

  let context: BrowserContext;
  let page: Page;
  let projectPath = "";

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext();
    page = await context.newPage();
  });
  test.afterAll(async () => {
    await context.close();
  });

  test("sign-in form: keyboard order and a wrong password keep the user on the form", async () => {
    await page.goto("/");
    const emailField = page.getByLabel("Email address");
    await emailField.click();
    await emailField.fill(email ?? "");
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
    await page.keyboard.type("not-the-password");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(page).not.toHaveURL(/\/overview/);

    await signIn(page);
    projectPath = new URL(page.url()).pathname.replace(/\/overview$/, "");
  });

  test("create-project dialog: validation, focus trap, Escape and focus return", async () => {
    await page.goto("/projects");
    const add = page.getByRole("button", { name: "Add project" });
    await add.click();
    const dialog = page.getByRole("dialog", { name: "Create project" });
    await expect(dialog).toBeVisible();

    const name = dialog.getByLabel("Project name");
    const submit = dialog.getByRole("button", { name: "Create project" });
    await name.fill("   a   ");
    await expect(submit).toBeDisabled();
    await name.fill("UI check");
    await expect(submit).toBeEnabled();

    // Tab and Shift+Tab never leave the open dialog.
    for (const key of ["Tab", "Tab", "Tab", "Tab", "Shift+Tab", "Shift+Tab"]) {
      await page.keyboard.press(key);
      expect(
        await dialog.evaluate((node) => node.contains(document.activeElement)),
      ).toBe(true);
    }

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(add).toBeFocused();
  });

  test("create project: loading state, then a server error shows a dismissable toast", async () => {
    await page.goto("/projects");
    // The mocked POST is held until the busy state has been checked.
    let releaseCreate = () => {};
    const createReleased = new Promise<void>((resolve) => {
      releaseCreate = resolve;
    });
    await page.route("**/api/v1/projects", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await createReleased;
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ detail: "Something went wrong." }),
      });
    });
    await page.getByRole("button", { name: "Add project" }).click();
    const dialog = page.getByRole("dialog", { name: "Create project" });
    await dialog.getByLabel("Project name").fill("UI error check");
    await dialog.getByRole("button", { name: "Create project" }).click();

    const busy = dialog.getByRole("button", { name: "Creating…" });
    await expect(busy).toBeVisible();
    await expect(busy).toBeDisabled();
    releaseCreate();

    const error = toasts(page).getByRole("alert");
    await expect(error).toBeVisible();
    // The dialog stays open so the user can retry; the toast can be
    // dismissed once the dialog is closed (the backdrop covers it until then).
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await toasts(page)
      .getByRole("button", { name: "Dismiss notification" })
      .click();
    await expect(error).toBeHidden();
    await page.unroute("**/api/v1/projects");
  });

  test("create project: success opens the new project", async () => {
    await page.goto("/projects");
    await page.getByRole("button", { name: "Add project" }).click();
    const dialog = page.getByRole("dialog", { name: "Create project" });
    await dialog.getByLabel("Project name").fill(`UI test ${Date.now()}`);
    const created = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/api/v1/projects" &&
        response.ok(),
    );
    await dialog.getByRole("button", { name: "Create project" }).click();
    const { id } = (await (await created).json()) as { id: string };
    await page.waitForURL(`**/projects/${id}/overview`);
    await expect(dialog).toBeHidden();
    projectPath = `/projects/${id}`;
  });

  test("scan lifecycle: Run now queues a scan and the badge follows the status", async () => {
    const now = new Date().toISOString();
    const profile = {
      id: "ui-profile-1",
      scanType: "DAST",
      name: "UI website scan",
      targetUrl: "https://example.com",
      frequency: "MANUAL",
      enabled: true,
      scheduleHour: 0,
      scheduleDay: 0,
      authorizationConfirmed: true,
      nextRunAt: null,
    };
    let queued = false;
    let polls = 0;
    const scan = (status: string) => ({
      id: "ui-scan-1",
      targetType: "DAST",
      target: "https://example.com",
      status,
      createdAt: now,
      completedAt: status === "SUCCEEDED" ? now : undefined,
      findingCount: status === "SUCCEEDED" ? 3 : 0,
    });
    await page.route(`**/api/v1${projectPath}/scan-profiles`, (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ json: [profile] })
        : route.fallback(),
    );
    await page.route(
      `**/api/v1${projectPath}/scan-profiles/${profile.id}/run`,
      (route) => {
        queued = true;
        return route.fulfill({
          status: 202,
          json: { requestId: "ui-scan-1", status: "QUEUED" },
        });
      },
    );
    await page.route(`**/api/v1${projectPath}/scans`, (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      if (!queued) return route.fulfill({ json: [] });
      polls += 1;
      const status = polls < 3 ? "RUNNING" : "SUCCEEDED";
      return route.fulfill({ json: [scan(status)] });
    });

    await page.goto(`${projectPath}/scans`);
    await page
      .getByRole("button", { name: `Run now for ${profile.name}` })
      .click();
    await expect(
      toasts(page).getByText("Scan queued. Status updates automatically."),
    ).toBeVisible();

    const history = page.getByRole("table", { name: "Scan history" });
    await expect(history.getByText("Running")).toBeVisible();
    // No reload: the page polls while a scan is active.
    await expect(history.getByText("Completed")).toBeVisible({
      timeout: 15_000,
    });
    await expect(history.getByText("Running")).toBeHidden();
    await page.unrouteAll();
  });
});
