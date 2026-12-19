import type { Access } from "@/lib/permissions";
import {
  PROJECT_GUEST_ROLE_KEY,
  WORKSPACE_GUEST_ROLE_KEY,
} from "@/lib/rbac/roles";

export function memberEmail(
  access: Pick<Access, "roleKey">,
  actorId: string | null,
  user: { id: string; email: string | null },
) {
  const role = access.roleKey("WORKSPACE");
  if (actorId === user.id) return user.email;
  // A project-only guest has no workspace role.
  return role &&
    role !== WORKSPACE_GUEST_ROLE_KEY &&
    access.roleKey("PROJECT") !== PROJECT_GUEST_ROLE_KEY
    ? user.email
    : null;
}
