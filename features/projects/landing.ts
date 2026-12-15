import type { ProjectLanding } from "@/features/account/preferences";
import { viewPath } from "@/features/views/url";
import { projectPath } from "@/lib/nav";

/**
 * Where opening a project leads. A start view the person marked for it (V7)
 * comes first, whatever `projectLanding` says: marking one is the more
 * specific choice, and it did nothing while the setting stayed on the
 * board (BARY-239). Otherwise the person's choice; "Start view" without
 * one is the board.
 */
export function projectLandingHref(
  workspaceId: string,
  projectSlug: string,
  landing: ProjectLanding,
  startViewSlug: string | null,
): string {
  if (startViewSlug) return viewPath(workspaceId, projectSlug, startViewSlug);
  const section =
    landing === "list" ? "list" : landing === "dashboard" ? "overview" : "";
  return projectPath(workspaceId, projectSlug, section);
}
