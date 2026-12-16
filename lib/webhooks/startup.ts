import "server-only";
import { auditWebhookReach } from "@/lib/webhooks/reach";

/**
 * At start-up (`instrumentation.ts`): which webhooks deliver less since
 * BARY-249, noted once each in the audit log and summed up in the server's
 * log — so the admin of a Docker install, who can't run
 * `bun run webhooks:audit`, finds them with `barynt logs`. Never throws,
 * never holds up the start.
 */
export async function reportWebhookReach(): Promise<void> {
  try {
    const report = await auditWebhookReach({ record: true });
    if (report.length === 0) return;
    const lines = report.map(({ hook, reach }) =>
      reach.kind === "none"
        ? `  ${hook.url} — nothing, its creator is no longer in the workspace`
        : `  ${hook.url} — not for ${reach.hidden} project(s) its creator can't see`,
    );
    console.warn(
      `[webhooks] ${report.length} webhook(s) only deliver what their creator can read:\n${lines.join("\n")}`,
    );
  } catch (error) {
    console.error("[webhooks] Reach check failed:", error);
  }
}
