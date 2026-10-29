import { describe, expect, it } from "vitest";
import {
  activeDestination,
  legacyPathRedirect,
  pagePath,
  projectPath,
  resolveRoute,
} from "../../src/routes";

describe("SecureHub routes", () => {
  it("resolves direct project and workspace links", () => {
    expect(resolveRoute("/projects/project-1/scans")).toEqual({
      page: "Project",
      tab: "Scans",
      projectId: "project-1",
    });
    expect(resolveRoute("/projects/project-1/views/knowledge-base")).toEqual({
      page: "Knowledge Base",
      tab: "Overview",
      projectId: "project-1",
    });
    expect(resolveRoute("/projects/project-1/views/ai-assistant")).toBeNull();
    expect(resolveRoute("/policies")).toBeNull();
    expect(resolveRoute("/not-a-page")).toBeNull();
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
    ).toBe("/projects/project-1/views/knowledge-base?intent=documents&q=owasp");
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
});
