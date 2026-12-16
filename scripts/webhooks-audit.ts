// Which webhooks deliver less since BARY-249: each webhook only carries
// events from projects its creator can read, and nothing once the creator
// has left the workspace or been deactivated.
//
//   bun run webhooks:audit            # list them
//   bun run webhooks:audit --record   # and note each in the audit log (once)
//
// Runs against DATABASE_URL from `.env`. A Docker install does the same at
// every start and writes the result to the app's log (`barynt logs`).

import { plugin } from "bun";

// `server-only` guards the modules below inside Next; a script is server
// side anyway (same stub as `scripts/docs-api/generate.ts`).
plugin({
  name: "server-only-stub",
  setup(build) {
    build.module("server-only", () => ({ exports: {}, loader: "object" }));
  },
});

const { db } = await import("@/lib/db");
const { auditWebhookReach } = await import("@/lib/webhooks/reach");

const record = process.argv.includes("--record");
const report = await auditWebhookReach({ record });

if (report.length === 0) {
  console.log("All webhooks reach every project of their workspace.");
} else {
  const workspaces = new Map(
    (
      await db.workspace.findMany({
        where: { id: { in: report.map((r) => r.hook.workspaceId) } },
        select: { id: true, slug: true },
      })
    ).map((w) => [w.id, w.slug]),
  );
  console.log(
    `${report.length} webhook(s) deliver less than before (BARY-249):\n`,
  );
  for (const { hook, reach } of report) {
    const where = workspaces.get(hook.workspaceId) ?? hook.workspaceId;
    const what =
      reach.kind === "none"
        ? "nothing — its creator is no longer in the workspace"
        : `not for ${reach.hidden} project(s) its creator can't see`;
    const off = hook.enabled ? "" : " (disabled)";
    console.log(`  ${where}  ${hook.url}${off}\n    ${what}`);
  }
  console.log(
    record
      ? "\nNoted in the audit log (once per webhook)."
      : "\nRun with --record to note them in the audit log.",
  );
}

await db.$disconnect();
