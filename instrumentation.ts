/**
 * Runs once when a server starts. For now only the webhook reach check
 * (BARY-249) — started, not awaited: `register` holds up the first
 * request until it returns, and the check needs the database.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportWebhookReach } = await import("@/lib/webhooks/startup");
  void reportWebhookReach();
}
