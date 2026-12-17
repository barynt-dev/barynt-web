/**
 * Runs once when a server starts. For now only moving old webhooks to a
 * project selection (BARY-265) — started, not awaited: `register` holds up
 * the first request until it returns, and the step needs the database.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { migrateWebhookScopes } = await import("@/lib/webhooks/startup");
  void migrateWebhookScopes();
}
