import type { Project, ProjectMember, ProjectRole } from "../../types/domain";

export interface VisibleProjectAccess {
  projectId: string;
  projectName: string;
  role: ProjectRole;
  canEdit: boolean;
  userId?: string;
}

export interface VisiblePerson {
  key: string;
  displayName: string;
  email: string;
  projects: VisibleProjectAccess[];
}

export async function loadVisiblePeople(
  projects: Project[],
  loadMembers: (projectId: string) => Promise<{ members: ProjectMember[] }>,
  concurrency = 3,
): Promise<{ people: VisiblePerson[]; failed: string[] }> {
  const failed: string[] = [];
  const byKey = new Map<string, VisiblePerson>();
  const queue = [...projects];
  const workers = Array.from(
    { length: Math.min(concurrency, queue.length) },
    async () => {
      while (queue.length) {
        const project = queue.shift();
        if (!project) return;
        try {
          const result = await loadMembers(project.id);
          for (const member of result.members || []) {
            const key = String(member.id || member.email);
            const current = byKey.get(key) || {
              key,
              displayName: member.displayName || member.email,
              email: member.email,
              projects: [],
            };
            current.projects.push({
              projectId: project.id,
              projectName: project.name,
              role: member.role,
              canEdit: project.role === "OWNER" && Boolean(member.id),
              userId: member.id,
            });
            byKey.set(key, current);
          }
        } catch {
          failed.push(project.name);
        }
      }
    },
  );
  await Promise.all(workers);
  const people = [...byKey.values()]
    .map((person) => ({
      ...person,
      projects: [...person.projects].sort((a, b) =>
        a.projectName.localeCompare(b.projectName),
      ),
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  return { people, failed };
}
