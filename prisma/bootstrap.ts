import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import { provisionSystemRbac } from "../lib/rbac-provision";
import { ensureWorkflowValues } from "../lib/workflow-provision";

/**
 * Non-destructive, idempotent system bootstrap: the shared RBAC permissions
 * and system roles (`provisionSystemRbac`), plus statuses, priorities and
 * issue types for any workspace that has none (BARY-280 — each workspace
 * owns its values; `createWorkspace()` gives a new one the defaults, this
 * only repairs one created some other way).
 *
 * `prisma migrate deploy` (the production path — see docker-compose.yml's
 * `migrate` service) only ever touches schema, never data, so a fresh
 * deployment is otherwise left unable to check a single permission.
 * This is the piece of `prisma/seed.ts` that isn't demo data — seed.ts calls
 * it too, instead of duplicating it, so the two can't drift apart.
 *
 * skipDuplicates / fill-only-what's-empty — safe to run again on an
 * already-provisioned or otherwise non-empty database, unlike
 * `prisma/seed.ts`, which deletes every row first.
 */
export async function bootstrapSystemData(db: PrismaClient): Promise<void> {
  await db.$transaction((tx) => provisionSystemRbac(tx));
  const filled = await db.$transaction((tx) => ensureWorkflowValues(tx));
  if (filled > 0)
    console.log(`✓ Default statuses etc. for ${filled} workspace(s)`);
}

if (import.meta.main) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = new PrismaClient({ adapter: new PrismaPg(pool) });

  bootstrapSystemData(db)
    .then(() => {
      console.log("✓ System data bootstrapped (RBAC, workspace statuses etc.)");
      return db.$disconnect();
    })
    .catch(async (err) => {
      console.error(err);
      await db.$disconnect();
      process.exit(1);
    });
}
