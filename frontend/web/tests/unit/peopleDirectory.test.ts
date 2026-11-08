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

it("lists open invitations as pending access without duplicating members", async () => {
  const now = Date.parse("2026-11-08T00:00:00Z");
  const result = await loadVisiblePeople(
    projects,
    async (id) => ({
      members:
        id === "p1"
          ? [
              {
                id: "u1",
                email: "Ada@example.test",
                displayName: "Ada",
                role: "EDITOR",
              },
            ]
          : [],
      invitations:
        id === "p1"
          ? [
              // Already a member: not shown again as pending.
              {
                id: "i1",
                email: "ada@example.test",
                role: "EDITOR",
                expiresAt: "2026-11-10T00:00:00Z",
                acceptedAt: null,
              },
              {
                id: "i2",
                email: "old@example.test",
                role: "VIEWER",
                expiresAt: "2026-11-01T00:00:00Z",
                acceptedAt: null,
              },
            ]
          : id === "p2"
            ? [
                {
                  id: "i3",
                  email: "ada@example.test",
                  role: "VIEWER",
                  expiresAt: "2026-11-10T00:00:00Z",
                  acceptedAt: null,
                },
                {
                  id: "i4",
                  email: "done@example.test",
                  role: "VIEWER",
                  expiresAt: "2026-11-10T00:00:00Z",
                  acceptedAt: "2026-11-02T00:00:00Z",
                },
              ]
            : [],
    }),
    3,
    now,
  );
  expect(result.people).toHaveLength(1);
  expect(result.people[0].displayName).toBe("Ada");
  expect(
    result.people[0].projects.map((item) => [
      item.projectName,
      item.role,
      Boolean(item.pending),
      item.canEdit,
    ]),
  ).toEqual([
    ["Alpha", "EDITOR", false, true],
    ["Beta", "VIEWER", true, false],
  ]);
});
