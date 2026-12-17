// Moves webhooks from before BARY-265 to a project selection — the
// projects their creator sees today, or turned off when the creator is
// gone — and lists every webhook that delivers from less than every
// project of its workspace.
//
//   bun run webhooks:audit
//
// Runs against DATABASE_URL from `.env`. A Docker install moves them at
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
const { migrateLegacyScopes } = await import("@/lib/webhooks/scope");

const moved = await migrateLegacyScopes();
if (moved.length > 0) {
  console.log(`Moved ${moved.length} webhook(s) to a project selection.\n`);
}

const hooks = await db.webhook.findMany({
  // Workspace webhooks only: a personal one (BARY-266) has no selection.
  where: { allProjects: false, ownerId: null },
  select: {
    url: true,
    enabled: true,
    workspace: { select: { slug: true } },
    _count: { select: { projects: true } },
  },
  orderBy: { createdAt: "asc" },
});

if (hooks.length === 0) {
  console.log("Every webhook delivers from all projects of its workspace.");
} else {
  console.log(
    `${hooks.length} webhook(s) deliver from picked projects only:\n`,
  );
  for (const hook of hooks) {
    const off = hook.enabled ? "" : " (turned off)";
    console.log(
      `  ${hook.workspace.slug}  ${hook.url}${off}\n    ${hook._count.projects} project(s)`,
    );
  }
}

await db.$disconnect();
