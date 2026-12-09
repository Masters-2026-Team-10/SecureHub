import { describe, expect, it } from "vitest";
import {
  ROUTES,
  activeDestination,
  legacyPathRedirect,
  pagePath,
  projectPath,
  resolveRoute,
} from "../../src/routes";

describe("SecureHub routes", () => {
  it("resolves direct project and workspace links", () => {
    expect(resolveRoute("/projects/project-1/scans")).toMatchObject({
      id: "ProjectScans",
      view: "Project",
      tab: "Scans",
      projectId: "project-1",
    });
    expect(
      resolveRoute("/projects/project-1/views/knowledge-base"),
    ).toMatchObject({
      id: "NotFound",
      view: "Not Found",
    });
    expect(
      resolveRoute("/projects/project-1/views/ai-assistant"),
    ).toMatchObject({
      id: "NotFound",
      view: "Not Found",
    });
    expect(resolveRoute("/policies")).toMatchObject({
      id: "NotFound",
      view: "Not Found",
    });
    expect(resolveRoute("/not-a-page")).toMatchObject({
      id: "NotFound",
      view: "Not Found",
    });
  });

  it("builds encoded scan-result links", () => {
    expect(projectPath("team/one", "Findings", "scan 2")).toBe(
      "/projects/team%2Fone/findings?scan=scan%202",
    );
    expect(pagePath("Dashboard", "project-1")).toBe("/");
    expect(pagePath("Scans", "project-1")).toBe("/projects/project-1/scans");
    expect(pagePath("Settings", "project-1")).toBe(
      "/projects/project-1/settings",
    );
  });

  it("redirects legacy duplicate routes and keeps safe query values", () => {
    expect(
      legacyPathRedirect("/projects/project-1/sources", "?scan=scan-1"),
    ).toBe("/projects/project-1/scans?scan=scan-1");
    expect(
      legacyPathRedirect(
        "/projects/project-1/sources",
        "?intent=documents&q=owasp",
      ),
    ).toBe("/projects/project-1/scans?intent=documents&q=owasp");
    expect(
      legacyPathRedirect("/projects/project-1/views/findings", "?finding=one"),
    ).toBe("/projects/project-1/findings?finding=one");
    expect(
      legacyPathRedirect(
        "/projects/project-1/views/settings",
        "?section=notifications",
      ),
    ).toBe("/projects/project-1/settings?section=notifications");
    expect(legacyPathRedirect("/projects/project-1/views/insights")).toBe(
      "/projects/project-1/overview",
    );
    expect(legacyPathRedirect("/projects/project-1/views/reports")).toBe(
      "/projects/project-1/overview",
    );
    expect(activeDestination("Project", "Sources")).toBe("Scans");
    expect(activeDestination("Dashboard")).toBe("Overview");
  });

  it("resolves login and unknown paths from the same route table", () => {
    expect(resolveRoute("/login")).toMatchObject({
      id: "Login",
      view: "Login",
      tab: "Overview",
    });
    expect(resolveRoute("/does-not-exist?from=email")).toMatchObject({
      id: "NotFound",
      view: "Not Found",
      tab: "Overview",
    });
    expect(ROUTES.at(-1)).toMatchObject({ id: "NotFound", path: "*" });
  });

  it("keeps every route definition unique and resolvable", () => {
    const ids = ROUTES.map((route) => route.id);
    const paths = ROUTES.map((route) => route.path);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(paths).size).toBe(paths.length);

    for (const definition of ROUTES) {
      if (definition.path === "*") continue;
      expect(resolveRoute(definition.path, "?q=one")).toMatchObject({
        id: definition.id,
        view: definition.view,
        tab: definition.tab,
      });
    }
  });
});
