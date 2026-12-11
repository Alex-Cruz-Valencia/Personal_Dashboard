"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ConnectionsView } from "@/lib/connections";
import { settingsHref, type PageId } from "@/lib/settings-registry";

const HEALTH_TEXT = { ok: "All connections working", warn: "A connection has a problem", bad: "A connection needs signing in again" } as const;

/**
 * The footer's "Connections", with a dot summing up this load (ok / warn / bad) on My day. It opens
 * Settings → Connections, which has every source, its status and how to connect it.
 */
export function ConnectionsLink({ health, from }: { health?: ConnectionsView["health"]; from: PageId }) {
  const query = Object.fromEntries(useSearchParams());
  // Without this load's summary (Health, Settings) there's no dot: it would claim more than we know.
  return (
    <Link
      href={settingsHref("connections", query, from)}
      className={health ? `conn__trigger conn__trigger--${health}` : "conn__trigger"}
      aria-label={health ? `Connections: ${HEALTH_TEXT[health]}` : "Connections"}
      title={health ? HEALTH_TEXT[health] : undefined}
    >
      {health ? <i aria-hidden="true" /> : null}
      Connections
    </Link>
  );
}
