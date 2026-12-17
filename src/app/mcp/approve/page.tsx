import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { config } from "@/lib/config";
import { oauthConfig, readPending } from "@/lib/mcp/oauth-store";

export const metadata: Metadata = { title: "Allow Claude · Personal Dashboard", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * Claude chat's Allow page, on the private deployment: Vercel's sign-in stands in front of it, so
 * reaching it already proves it's you. Allow posts to `/api/mcp/oauth/consent` from this page only.
 */
export default async function ApprovePage({ searchParams }: PageProps<"/mcp/approve">) {
  if (config.mcp.only || !oauthConfig()) notFound();
  const sp = await searchParams;
  const req = typeof sp.req === "string" && /^[A-Za-z0-9_-]{20,100}$/.test(sp.req) ? sp.req : null;
  let pending = null;
  let storeDown = false;
  if (req) {
    try {
      pending = await readPending(req);
    } catch {
      storeDown = true;
    }
  }

  return (
    <main className="legal oauth">
      <h1>Allow Claude to read your dashboard?</h1>
      {pending && req ? (
        <>
          <p>
            Claude chat ({new URL(pending.redirectUri).host}) is asking to connect to your Personal Dashboard. It will be able to read
            today, messages with their AI summaries, the week ahead, tomorrow and training.
          </p>
          <ul>
            <li>Read-only: it can&apos;t change tasks, send anything or book time.</li>
            <li>Message text from other people reaches Claude marked as third-party content.</li>
            <li>Disconnect any time in the dashboard&apos;s Connections window.</li>
          </ul>
          <form method="post" action="/api/mcp/oauth/consent" className="oauth__actions">
            <input type="hidden" name="req" value={req} />
            <button type="submit" name="decision" value="allow" className="oauth__allow" autoFocus>
              Allow
            </button>
            <button type="submit" name="decision" value="deny" className="oauth__deny">
              Don&apos;t allow
            </button>
          </form>
        </>
      ) : (
        <p>{storeDown ? "The sign-in store didn't answer. Try connecting again in a minute." : "This request has expired or was already answered. Start again from Claude's connector settings."}</p>
      )}
    </main>
  );
}
