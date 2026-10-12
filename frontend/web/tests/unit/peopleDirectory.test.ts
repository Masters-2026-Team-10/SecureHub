import { expect, it } from "vitest";
import { loadVisiblePeople } from "../../src/features/settings/peopleDirectory";
import type { Project, ProjectMembers } from "../../src/types/domain";

const projects: Project[] = [
  { id: "p1", name: "Alpha", role: "OWNER" },
  { id: "p2", name: "Beta", role: "VIEWER" },
  { id: "p3", name: "Gamma", role: "EDITOR" },
];

it("deduplicates people and only marks Owner projects as editable", async () => {
  const result = await loadVisiblePeople(projects, async (id) => {
    const members: ProjectMembers["members"] = [
      {
        id: "u1",
        email: "ada@example.test",
        displayName: "Ada",
        role: id === "p1" ? "OWNER" : "EDITOR",
      },
    ];
    return { members, invitations: [] };
  });
  expect(result.failed).toEqual([]);
  expect(result.people).toHaveLength(1);
  expect(
    result.people[0].projects.map((item) => [item.projectName, item.canEdit]),
  ).toEqual([
    ["Alpha", true],
    ["Beta", false],
    ["Gamma", false],
  ]);
});

it("records failed project reads separately from empty membership", async () => {
  const result = await loadVisiblePeople(projects, async (id) => {
    if (id === "p2") throw new Error("forbidden");
    return { members: [], invitations: [] };
  });
  expect(result.people).toEqual([]);
  expect(result.failed).toEqual(["Beta"]);
});
