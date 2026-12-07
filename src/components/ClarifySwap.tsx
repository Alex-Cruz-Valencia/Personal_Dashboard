"use client";

import type { ReactNode } from "react";
import { setClarifyOpen, useClarifyOpen } from "@/lib/clarify-open";
import { ClarifyPanel } from "./Clarify";

/**
 * While Clarify is open it takes the calendar and task area: a list to pick from beside the item
 * that's open. Closing it puts the cards back exactly as they were.
 */
export function ClarifySwap({ ai, children }: { ai: boolean; children: ReactNode }) {
  const open = useClarifyOpen();
  if (!open) return <>{children}</>;
  return (
    <section className="card clarify-wide">
      <ClarifyPanel ai={ai} onExit={() => setClarifyOpen(false)} />
    </section>
  );
}
