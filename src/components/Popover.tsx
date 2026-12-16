"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useRefreshHold } from "./useRefreshHold";
import type { Theme } from "@/lib/settings";

/**
 * Blur whatever has focus, so a field that saves on blur saves now. For close
 * buttons inside a card: Safari doesn't move focus to a clicked button, so the
 * field being edited would otherwise unmount without its blur.
 */
export function flushFocus() {
  const active = document.activeElement;
  if (active instanceof HTMLElement) active.blur();
}

interface PopoverProps {
  /** Screen rect of the element the popover points at. */
  anchor: DOMRect;
  /** Portalled outside `.morning`, so it carries its own theme. */
  theme: Theme;
  onClose: () => void;
  /** Close when the page scrolls (good for read-only cards, not for editors). */
  closeOnScroll?: boolean;
  /**
   * "center" (default) centres the card under the anchor; "point" puts its top-left corner at
   * the anchor, like a context menu opened at the pointer; "side" sits beside the anchor and may
   * use nearly the full height of the window, like Google Calendar's event card.
   */
  align?: "center" | "point" | "side";
  /** Change this when the content changes size after opening, so the card is placed again. */
  layoutKey?: string;
  /** Unsaved work inside: a stray click or Esc leaves it open, and only its own buttons close it. */
  hold?: boolean;
  className?: string;
  ariaLabel: string;
  children: ReactNode;
}

/**
 * A portalled card anchored to an on-screen element: positions itself below the
 * anchor (or above when there's more room), clamps into the viewport, and
 * closes on outside-click / Esc / (optionally) scroll.
 */
export function Popover({
  anchor,
  theme,
  onClose,
  closeOnScroll = false,
  align = "center",
  layoutKey,
  hold = false,
  className,
  ariaLabel,
  children,
}: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  // The page's auto-refresh waits while any popover is open, and runs once it closes.
  useRefreshHold("popover");
  const holdRef = useRef(hold);
  useEffect(() => {
    holdRef.current = hold;
  }, [hold]);
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number }>(
    { top: -9999, left: -9999, maxHeight: 400 },
  );

  // Measure the rendered card, then place it. Canonical useLayoutEffect use.
  /* eslint-disable react-hooks/set-state-in-effect */
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (vw < 120 || vh < 120) {
      // Hidden / detached pane reports 0×0 — don't compute against garbage.
      setPos({ top: 24, left: 12, maxHeight: 600 });
      return;
    }

    const clamp = (n: number, lo: number, hi: number) =>
      Math.max(lo, Math.min(n, hi));

    const width = el.offsetWidth;
    // The card's full height, not its rendered one: the first measure happens
    // under the initial maxHeight, which would cap a tall card (settings, the
    // task editor) and place it too low, running off the bottom of the screen.
    const height = el.scrollHeight + (el.offsetHeight - el.clientHeight);
    const gap = align === "point" ? 2 : 8;
    const margin = 12;

    // The anchor may be partly or fully off-screen (scrolled list) — clamp it
    // into the viewport before measuring the room around it.
    const aTop = clamp(anchor.top, 0, vh);
    const aBottom = clamp(anchor.bottom, 0, vh);
    const roomBelow = vh - aBottom - gap - margin;
    const roomAbove = aTop - gap - margin;
    const below = roomBelow >= Math.min(height, 200) || roomBelow >= roomAbove;

    if (align === "side") {
      const tallest = vh - 2 * margin;
      const fits = Math.min(height, tallest);
      const sideGap = 12;
      const right = anchor.right + sideGap;
      const left = anchor.left - sideGap - width;
      // The side with room, else whichever covers the event least (a phone has no side to use).
      const x = right + width <= vw - margin ? right : left >= margin ? left : (vw - width) / 2;
      setPos({
        top: clamp(anchor.top - 48, margin, Math.max(margin, vh - fits - margin)),
        left: clamp(x, margin, Math.max(margin, vw - width - margin)),
        maxHeight: tallest,
      });
      return;
    }

    const maxHeight = clamp(below ? roomBelow : roomAbove, 160, vh - 2 * margin);
    const fit = Math.min(height, maxHeight);
    const top = clamp(
      below ? aBottom + gap : aTop - gap - fit,
      margin,
      Math.max(margin, vh - fit - margin),
    );

    const left = clamp(
      align === "point" ? anchor.left : anchor.left + anchor.width / 2 - width / 2,
      margin,
      Math.max(margin, vw - width - margin),
    );

    setPos({ top, left, maxHeight });
  }, [anchor, align, layoutKey]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    // The editors save a field on blur. Closing unmounts the card before focus
    // would leave it, so blur first: a typed name or note isn't silently lost.
    const close = () => {
      if (ref.current?.contains(document.activeElement)) flushFocus();
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !holdRef.current) close();
    };
    const onScroll = () => close();
    // A phone's keyboard and address bar change the height alone; that isn't a new layout.
    let width = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth !== width) close();
      width = window.innerWidth;
    };
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !holdRef.current) close();
    };

    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    if (closeOnScroll) window.addEventListener("scroll", onScroll, true);
    // Defer so the click that opened this doesn't immediately close it.
    const t = window.setTimeout(
      () => document.addEventListener("pointerdown", onDown),
      0,
    );

    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
      window.clearTimeout(t);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [onClose, closeOnScroll]);

  return createPortal(
    <div
      ref={ref}
      className={className}
      data-theme={theme === "system" ? undefined : theme}
      role="dialog"
      aria-label={ariaLabel}
      style={{ top: pos.top, left: pos.left, maxHeight: pos.maxHeight }}
    >
      {children}
    </div>,
    document.body,
  );
}
