import type {
  Project,
  ProjectInvitation,
  ProjectMember,
  ProjectRole,
} from "../../types/domain";

export interface VisibleProjectAccess {
  projectId: string;
  projectName: string;
  role: ProjectRole;
  canEdit: boolean;
  userId?: string;
  /** Invited but not yet a member; access starts after first sign-in. */
  pending?: boolean;
}

export interface VisiblePerson {
  key: string;
  displayName: string;
  email: string;
  projects: VisibleProjectAccess[];
}

export async function loadVisiblePeople(
  projects: Project[],
  loadMembers: (projectId: string) => Promise<{
    members: ProjectMember[];
    invitations?: ProjectInvitation[];
  }>,
  concurrency = 3,
  now = Date.now(),
): Promise<{ people: VisiblePerson[]; failed: string[] }> {
  const failed: string[] = [];
  const byKey = new Map<string, VisiblePerson>();
  const personFor = (email: string, displayName?: string) => {
    const key = email.toLowerCase();
    const person = byKey.get(key) || {
      key,
      displayName: displayName || email,
      email,
      projects: [],
    };
    // A pending invite only knows the email; prefer a member's real name.
    if (displayName && person.displayName === person.email) {
      person.displayName = displayName;
    }
    byKey.set(key, person);
    return person;
  };
  const queue = [...projects];
  const workers = Array.from(
    { length: Math.min(concurrency, queue.length) },
    async () => {
      while (queue.length) {
        const project = queue.shift();
        if (!project) return;
        try {
          const result = await loadMembers(project.id);
          const memberEmails = new Set<string>();
          for (const member of result.members || []) {
            memberEmails.add(member.email.toLowerCase());
            personFor(member.email, member.displayName).projects.push({
              projectId: project.id,
              projectName: project.name,
              role: member.role,
              canEdit: project.role === "OWNER" && Boolean(member.id),
              userId: member.id,
            });
          }
          const pendingEmails = new Set<string>();
          for (const invitation of result.invitations || []) {
            const email = invitation.email.toLowerCase();
            if (
              invitation.acceptedAt ||
              Date.parse(invitation.expiresAt) <= now ||
              memberEmails.has(email) ||
              pendingEmails.has(email)
            ) {
              continue;
            }
            // Invitations are newest first, so the first one per email wins.
            pendingEmails.add(email);
            personFor(invitation.email).projects.push({
              projectId: project.id,
              projectName: project.name,
              role: invitation.role,
              canEdit: false,
              pending: true,
            });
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
