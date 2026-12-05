import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

declare const process: { env: Record<string, string | undefined> };

// Budgets. Targets in openspec/changes/frontend-performance-plan/ (was docs/exec-plans/frontend-performance-plan.md); the Slow 3G
// budget is a regression guard at today's level (3.2–5.1 s) until the 3 s target
// is reachable (it needs backend round-trip work).
const BUDGET = {
  slow3gUsableMs: Number(process.env.SECUREHUB_PERF_USABLE_MS ?? 6000),
  cls: 0.05,
  longTaskMs: 200,
  interactionMs: 200,
};
// Slow 3G as used in the audit: 400 ms RTT, 400 kbit/s each way, 4× slower CPU.
const SLOW_3G = {
  latency: 400,
  downloadThroughput: 51200,
  uploadThroughput: 51200,
};
const CPU_SLOWDOWN = 4;

const email = process.env.SECUREHUB_E2E_EMAIL;
const password = process.env.SECUREHUB_E2E_PASSWORD;

type Vitals = { cls: number; longTasks: number[]; events: number[] };

// Collected in the page from the first paint: layout shifts, long tasks, slow interactions.
function observeVitals() {
  const vitals = { cls: 0, longTasks: [] as number[], events: [] as number[] };
  (window as unknown as { __vitals: typeof vitals }).__vitals = vitals;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & {
      value: number;
      hadRecentInput: boolean;
    })[])
      if (!entry.hadRecentInput) vitals.cls += entry.value;
  }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      vitals.longTasks.push(entry.duration);
  }).observe({ type: "longtask", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & {
      interactionId?: number;
    })[])
      if (entry.interactionId) vitals.events.push(entry.duration);
  }).observe({
    type: "event",
    durationThreshold: 16,
    buffered: true,
  } as PerformanceObserverInit);
}

const vitals = (page: Page) =>
  page.evaluate(() => (window as unknown as { __vitals: Vitals }).__vitals);

async function throttle(page: Page, context: BrowserContext, network = true) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  if (network)
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      ...SLOW_3G,
    });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });
}

/** Page heading visible and no loading indicator left. */
async function waitUntilUsable(page: Page) {
  await page.waitForFunction(
    () => {
      const heading = document.querySelector("main h1, main h2");
      return (
        heading !== null &&
        heading.getBoundingClientRect().height > 0 &&
        !document.querySelector("[aria-busy='true'], .app-loading")
      );
    },
    null,
    { timeout: 60_000, polling: 100 },
  );
}

test.describe("performance budgets (signed in)", () => {
  test.skip(
    !email || !password,
    "Set SECUREHUB_E2E_EMAIL and SECUREHUB_E2E_PASSWORD (local stack required)",
  );
  test.describe.configure({ mode: "serial" });

  let storageState: Awaited<ReturnType<BrowserContext["storageState"]>>;
  let projectPath = "";

  test.beforeAll(async ({ browser }: { browser: Browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/");
    await page.getByLabel("Email address").fill(email ?? "");
    await page.getByLabel("Password", { exact: true }).fill(password ?? "");
    await page.getByRole("button", { name: /Sign in/ }).click();
    await page.waitForURL(/\/projects\/[^/]+\/overview/);
    projectPath = new URL(page.url()).pathname.replace(/\/overview$/, "");
    storageState = await context.storageState();
    await context.close();
  });

  const routes = (): [string, string][] => [
    ["Projects", "/projects"],
    ["Overview", `${projectPath}/overview`],
    ["Scans", `${projectPath}/scans`],
    ["Findings", `${projectPath}/findings`],
    ["Settings", `${projectPath}/settings`],
  ];

  test("every console page is usable on Slow 3G without layout shift or long tasks", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "timed once, on desktop");
    test.setTimeout(10 * 60_000);
    const results: string[] = [];
    const measure = async (name: string, path: string) => {
      const context = await browser.newContext({ storageState });
      await context.addInitScript(observeVitals);
      const page = await context.newPage();
      await throttle(page, context);
      const started = Date.now();
      await page.goto(path);
      await waitUntilUsable(page);
      const usableMs = Date.now() - started;
      await page.waitForTimeout(3000); // late shifts, e.g. data arriving after first paint
      const { cls, longTasks } = await vitals(page);
      await context.close();
      const longestTask = Math.max(0, ...longTasks);
      results.push(
        `${name}: usable ${usableMs} ms, CLS ${cls.toFixed(3)}, longest task ${longestTask.toFixed(0)} ms`,
      );
      return { usableMs, cls, longestTask };
    };
    const withinBudget = (m: Awaited<ReturnType<typeof measure>>) =>
      m.usableMs <= BUDGET.slow3gUsableMs &&
      m.cls <= BUDGET.cls &&
      m.longestTask <= BUDGET.longTaskMs;
    for (const [name, path] of routes()) {
      // A shared CI runner can stall one load; a real regression repeats, so a miss is measured again.
      let measured = await measure(name, path);
      if (!withinBudget(measured))
        measured = await measure(`${name} (retry)`, path);
      expect
        .soft(measured.usableMs, `${name} usable on Slow 3G`)
        .toBeLessThanOrEqual(BUDGET.slow3gUsableMs);
      expect.soft(measured.cls, `${name} CLS`).toBeLessThanOrEqual(BUDGET.cls);
      expect
        .soft(measured.longestTask, `${name} longest task`)
        .toBeLessThanOrEqual(BUDGET.longTaskMs);
    }
    await testInfo.attach("slow-3g-results.txt", { body: results.join("\n") });
  });

  test("pages do not shift on mobile", async ({ browser }, testInfo) => {
    test.skip(
      testInfo.project.name !== "mobile",
      "checked on the mobile layout",
    );
    for (const [name, path] of routes()) {
      const context = await browser.newContext({
        storageState,
        viewport: { width: 412, height: 823 },
        isMobile: true,
        hasTouch: true,
      });
      await context.addInitScript(observeVitals);
      const page = await context.newPage();
      await page.goto(path);
      await waitUntilUsable(page);
      await page.waitForTimeout(2000);
      expect
        .soft((await vitals(page)).cls, `${name} mobile CLS`)
        .toBeLessThanOrEqual(BUDGET.cls);
      await context.close();
    }
  });

  test("findings filtering stays responsive with 2,000 findings", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "measured once, on desktop");
    test.setTimeout(3 * 60_000); // three runs at 4x CPU on a shared runner
    const severities = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"];
    const findings = JSON.stringify(
      Array.from({ length: 2000 }, (_, index) => ({
        id: `perf-${index}`,
        scanId: "perf-scan",
        scanner: index % 2 ? "semgrep" : "zap",
        ruleId: `rule-${index % 97}`,
        title: `Synthetic finding ${index} sql injection candidate`,
        severity: severities[index % severities.length],
        location: `src/module-${index % 40}/file-${index}.ts:${index % 300}`,
        reviewState: "NEEDS_REVIEW",
        assignee: null,
        evidence: {},
      })),
    );
    // One run: type and clear the search on a fresh page, return every interaction.
    const measure = async () => {
      const context = await browser.newContext({ storageState });
      await context.addInitScript(observeVitals);
      // Large-data fixture: the real API is replaced for this page only.
      await context.route(
        /\/api\/v1\/projects\/[^/]+\/findings(\?|$)/,
        (route) =>
          route.fulfill({ contentType: "application/json", body: findings }),
      );
      const page = await context.newPage();
      await throttle(page, context, false);
      await page.goto(`${projectPath}/findings`);
      await waitUntilUsable(page);
      const search = page.getByPlaceholder(/Search title, rule, location/);
      await search.click();
      await search.pressSequentially("sql 1", { delay: 60 });
      await page.waitForTimeout(500);
      await search.fill("");
      await page.waitForTimeout(500);
      const { events } = await vitals(page);
      await context.close();
      return events;
    };
    // A shared CI runner stalls single interactions; a real regression is slow
    // in most runs. Judge the median of three runs' worst interactions.
    const runs: number[][] = [];
    for (let run = 0; run < 3; run++) runs.push(await measure());
    const worsts = runs.map((events) => Math.max(0, ...events));
    const median = [...worsts].sort((a, b) => a - b)[1];
    await testInfo.attach("findings-2000.txt", {
      body: [
        `median worst interaction ${median.toFixed(0)} ms at ${CPU_SLOWDOWN}x CPU`,
        ...runs.map(
          (events, run) =>
            `run ${run + 1}: worst ${worsts[run].toFixed(0)} ms; all ${events.map((ms) => ms.toFixed(0)).join(", ")}`,
        ),
      ].join("\n"),
    });
    expect(
      median,
      "worst Findings interaction (median of 3 runs)",
    ).toBeLessThanOrEqual(BUDGET.interactionMs);
  });

  test("brand and theme: one light theme and the logo in its own colours, even in OS dark mode", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState,
      colorScheme: "dark",
    });
    const page = await context.newPage();
    await page.goto(`${projectPath}/overview`);
    await waitUntilUsable(page);
    expect(
      await page.evaluate(
        () => getComputedStyle(document.documentElement).colorScheme,
      ),
    ).toBe("light");
    expect(
      await page.evaluate(() => document.documentElement.dataset.theme ?? null),
    ).toBeNull();
    await expect(page.getByRole("button", { name: /^Theme:/ })).toHaveCount(0);
    const lockup = page.locator(".sidebar .brand-logo-lockup");
    await expect(lockup).toHaveAttribute(
      "src",
      /securehub-lockup-[\w-]+\.svg$/,
    );
    const { filter, mixBlend } = await lockup.evaluate((img) => ({
      filter: getComputedStyle(img).filter,
      mixBlend: getComputedStyle(img).mixBlendMode,
    }));
    expect(filter, "the logo must not be recoloured").toBe("none");
    expect(mixBlend).toBe("normal");
    await context.close();
  });
});
