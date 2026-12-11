/**
 * Runs once when a server instance starts, before it answers requests: load the service keys saved
 * in Settings → Connections (`lib/keys/store.ts`) so the first request already sees them.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { loadKeys } = await import("./lib/keys/store");
  await loadKeys();
}
