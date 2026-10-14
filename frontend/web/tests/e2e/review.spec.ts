import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

declare const process: { env: Record<string, string | undefined> };

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const email = process.env.SECUREHUB_E2E_EMAIL;
const password = process.env.SECUREHUB_E2E_PASSWORD;

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(WCAG_TAGS)
    .analyze();
  const found = violations.flatMap(({ id, nodes }) =>
    nodes.map((node) =>
      `${id}: ${node.target.join(" ")} ${node.any[0]?.message ?? ""}`.trim(),
    ),
  );
  expect.soft(found).toEqual([]);
}

async function capture(page: Page, name: string) {
  await test.info().attach(name, {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  });
}

test("sign-in page passes axe in a real browser", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("Email address")).toBeVisible();
  await capture(page, "sign-in");
  await expectNoViolations(page);
});

test.describe("signed-in workspace", () => {
  test.skip(
    !email || !password,
    "Set SECUREHUB_E2E_EMAIL and SECUREHUB_E2E_PASSWORD to review signed-in pages",
  );

  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Email address").fill(email ?? "");
    await page.getByLabel("Password", { exact: true }).fill(password ?? "");
    await page.getByRole("button", { name: /Sign in/ }).click();
    await expect(page.locator("#main-content")).toBeVisible();
  });

  for (const view of ["dashboard", "findings", "scans"] as const) {
    test(`${view} is reviewed for layout and accessibility`, async ({
      page,
    }) => {
      if (view !== "dashboard") {
        const menu = page.getByRole("button", { name: "Open navigation" });
        if (await menu.isVisible()) await menu.click();
        await page
          .getByRole("navigation", { name: "Main navigation" })
          .getByRole("button", {
            name: view === "findings" ? "Findings" : "Scans",
            exact: true,
          })
          .click();
      }
      await page.waitForLoadState("networkidle");
      await capture(page, view);
      const overflow = await page.evaluate(() => {
        const insideScroller = (element: Element) => {
          for (
            let parent = element.parentElement;
            parent && parent.id !== "main-content";
            parent = parent.parentElement
          ) {
            if (["auto", "scroll"].includes(getComputedStyle(parent).overflowX))
              return true;
          }
          return false;
        };
        const edges = Array.from(document.querySelectorAll("#main-content *"))
          .filter((element) => !insideScroller(element))
          .map((element) => Math.round(element.getBoundingClientRect().right));
        return Math.max(0, ...edges) - document.documentElement.clientWidth;
      });
      expect
        .soft(overflow, "page should not scroll horizontally")
        .toBeLessThanOrEqual(0);
      await expectNoViolations(page);
    });
  }
});
