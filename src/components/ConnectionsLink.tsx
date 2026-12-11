"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ConnectionsView } from "@/lib/connections";
import { settingsHref } from "@/lib/settings-registry";

const HEALTH_TEXT = { ok: "All connections working", warn: "A connection has a problem", bad: "A connection needs signing in again" } as const;

/**
 * The footer's "Connections", with a dot summing up this load (ok / warn / bad). It opens
 * Settings → Connections, which has every source, its status and how to connect it.
 */
export function ConnectionsLink({ health }: { health: ConnectionsView["health"] }) {
  const query = Object.fromEntries(useSearchParams());
  return (
    <Link
      href={settingsHref("connections", query, "day")}
      className={`conn__trigger conn__trigger--${health}`}
      aria-label={`Connections: ${HEALTH_TEXT[health]}`}
      title={HEALTH_TEXT[health]}
    >
      <i aria-hidden="true" />
      Connections
    </Link>
  );
}
