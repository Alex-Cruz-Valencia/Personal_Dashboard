"use client";

import type { ReactNode } from "react";
import { setClarifyOpen, useClarifyOpen } from "@/lib/clarify-open";
import { ClarifyPanel } from "./Clarify";
import { usePrivacy } from "./Privacy";

/**
 * While Clarify is open it takes the calendar and task area: a list to pick from beside the item
 * that's open. Closing it puts the cards back exactly as they were.
 */
export function ClarifySwap({ ai, children }: { ai: boolean; children: ReactNode }) {
  const open = useClarifyOpen();
  // Privacy mode: Clarify loads every item's text, so it stays shut (and an open one closes).
  const privacy = usePrivacy();
  if (!open || privacy) return <>{children}</>;
  return (
    <section className="card clarify-wide">
      <ClarifyPanel ai={ai} onExit={() => setClarifyOpen(false)} />
    </section>
  );
}
