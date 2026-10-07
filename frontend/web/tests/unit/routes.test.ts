import { describe, expect, it } from "vitest";
import { pagePath, projectPath, resolveRoute } from "../../src/routes";

describe("SecureHub routes", () => {
  it("resolves direct project and workspace links", () => {
    expect(resolveRoute("/projects/project-1/scans")).toEqual({
      page: "Project",
      tab: "Scans",
      projectId: "project-1",
    });
    expect(resolveRoute("/projects/project-1/views/ai-assistant")).toEqual({
      page: "AI Assistant",
      tab: "Overview",
      projectId: "project-1",
    });
    expect(resolveRoute("/not-a-page")).toBeNull();
  });

  it("builds encoded scan-result links", () => {
    expect(projectPath("team/one", "Findings", "scan 2")).toBe(
      "/projects/team%2Fone/findings?scan=scan%202",
    );
    expect(pagePath("Dashboard", "project-1")).toBe("/");
  });
});
