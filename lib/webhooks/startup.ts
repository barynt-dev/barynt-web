import "server-only";
import { migrateLegacyScopes } from "@/lib/webhooks/scope";

/**
 * At start-up (`instrumentation.ts`): moves webhooks from before BARY-265
 * to a project selection (`migrateLegacyScopes`) and sums up in the
 * server's log what that took away — so the admin of a Docker install, who
 * can't run `bun run webhooks:audit`, finds them with `barynt logs`. A
 * no-op once every webhook is moved. Never throws, never holds up the start.
 */
export async function migrateWebhookScopes(): Promise<void> {
  try {
    const report = await migrateLegacyScopes();
    const changed = report.filter((r) => r.outcome !== "all");
    if (changed.length === 0) return;
    const lines = changed.map(({ hook, outcome, hidden }) =>
      outcome === "off"
        ? `  ${hook.url} — turned off, its creator is no longer in the workspace`
        : `  ${hook.url} — not for ${hidden} project(s) its creator couldn't see`,
    );
    console.warn(
      `[webhooks] ${changed.length} webhook(s) now deliver from a project selection with less than every project:\n${lines.join("\n")}`,
    );
  } catch (error) {
    console.error(
      "[webhooks] Moving webhooks to a project selection failed:",
      error,
    );
  }
}
