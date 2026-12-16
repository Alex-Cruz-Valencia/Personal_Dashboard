"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { activeHolds, holdReason, isTypingTarget, onHoldsChange } from "@/lib/refresh-hold";

/** How often a held refresh looks again to see whether you're done. */
const RECHECK_MS = 500;

/**
 * Re-renders the dashboard on a timer so "now", weather, tasks, agenda and
 * mail stay current without a manual reload. Only fires while the tab is
 * visible, and also refreshes when you switch back to the tab (throttled).
 *
 * A refresh that comes due while you're mid-action (a popover or dialog open, a drag, the
 * pointer pressed, typing in a field, input in the last two seconds) waits, and runs as soon
 * as you're done, so rows don't shuffle under the cursor (`lib/refresh-hold.ts`).
 */
export function AutoRefresh({ intervalMs = 60_000 }: { intervalMs?: number }) {
  const router = useRouter();
  const lastRef = useRef(0);

  useEffect(() => {
    let pointerDown = false;
    let dragging = false;
    let lastInput = -Infinity;
    let pending = false;
    let recheck: number | undefined;

    const held = () =>
      holdReason({
        holds: activeHolds(),
        pointerDown,
        dragging,
        typing: isTypingTarget(document.activeElement as HTMLElement | null),
        marked: document.querySelector("dialog[open], [data-refresh-hold]") !== null,
        sinceInput: Date.now() - lastInput,
      }) !== null;

    const run = () => {
      pending = false;
      window.clearInterval(recheck);
      recheck = undefined;
      lastRef.current = Date.now();
      router.refresh();
    };
    // Runs a refresh that was waiting, once nothing holds it.
    const settle = () => {
      if (pending && document.visibilityState === "visible" && !held()) run();
    };
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      if (!held()) return run();
      pending = true;
      recheck ??= window.setInterval(settle, RECHECK_MS);
    };

    const id = window.setInterval(refresh, intervalMs);

    const onVisible = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastRef.current > 30_000
      ) {
        refresh();
      }
    };
    const input = () => {
      lastInput = Date.now();
    };
    const down = () => {
      pointerDown = true;
      input();
    };
    const up = () => {
      pointerDown = false;
      input();
    };
    const dragStart = () => {
      dragging = true;
      input();
    };
    const dragEnd = () => {
      dragging = false;
      input();
    };
    const opts = { capture: true, passive: true } as const;
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pointerdown", down, opts);
    window.addEventListener("pointerup", up, opts);
    window.addEventListener("pointercancel", up, opts);
    window.addEventListener("pointermove", input, opts);
    window.addEventListener("keydown", input, opts);
    window.addEventListener("wheel", input, opts);
    window.addEventListener("dragstart", dragStart, opts);
    window.addEventListener("dragend", dragEnd, opts);
    window.addEventListener("drop", dragEnd, opts);
    // A drag that ends outside the window never says so; the tab losing focus counts as done.
    window.addEventListener("blur", up);
    window.addEventListener("blur", dragEnd);
    const unsubscribe = onHoldsChange(settle);

    return () => {
      window.clearInterval(id);
      window.clearInterval(recheck);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pointerdown", down, opts);
      window.removeEventListener("pointerup", up, opts);
      window.removeEventListener("pointercancel", up, opts);
      window.removeEventListener("pointermove", input, opts);
      window.removeEventListener("keydown", input, opts);
      window.removeEventListener("wheel", input, opts);
      window.removeEventListener("dragstart", dragStart, opts);
      window.removeEventListener("dragend", dragEnd, opts);
      window.removeEventListener("drop", dragEnd, opts);
      window.removeEventListener("blur", up);
      window.removeEventListener("blur", dragEnd);
      unsubscribe();
    };
  }, [router, intervalMs]);

  return null;
}
