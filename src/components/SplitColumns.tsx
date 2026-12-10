"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { writePrefs } from "@/lib/prefs-cookie";
import { DEFAULT_SPLIT, SPLIT_MAX, SPLIT_MIN, clampSplit, splitAt, splitColumns, splitForKey } from "@/lib/split";

/**
 * The calendar + tasks row (`.twocol`) with a hidden handle in the gap between the two cards: it
 * shows only on hover or keyboard focus, drags or arrow-keys the split, and double-click (or Enter)
 * resets it. The choice goes to the `dashboard_prefs` cookie, so the server renders it next time.
 * Narrow screens stack the cards and hide the handle (CSS).
 */
export function SplitColumns({ split: saved, children }: { split: number; children: ReactNode }) {
  const [split, setSplit] = useState(() => clampSplit(saved));
  const [dragging, setDragging] = useState(false);
  const [committed, setCommitted] = useState(saved);
  const rowRef = useRef<HTMLDivElement>(null);

  // A new server value (a ?split= link, another tab's cookie) wins over the local one.
  const [seen, setSeen] = useState(saved);
  if (seen !== saved) {
    setSeen(saved);
    setSplit(clampSplit(saved));
    setCommitted(clampSplit(saved));
  }

  const save = (next: number) => {
    setSplit(next);
    setCommitted(next);
    writePrefs({ split: next });
  };

  const fromPointer = (x: number): number | null => {
    const row = rowRef.current;
    if (!row) return null;
    const r = row.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
    return splitAt(x, r.left, r.width, gap);
  };

  const style = { "--twocol-cols": splitColumns(split), "--twocol-split": split / 100 } as CSSProperties;

  return (
    <div ref={rowRef} className={`twocol${dragging ? " twocol--resizing" : ""}`} style={style}>
      {children}
      <div
        className="twocol__handle"
        role="separator"
        aria-orientation="vertical"
        aria-label="Calendar and tasks width"
        aria-valuemin={SPLIT_MIN}
        aria-valuemax={SPLIT_MAX}
        aria-valuenow={split}
        aria-valuetext={`Calendar ${split}%, tasks ${100 - split}%`}
        tabIndex={0}
        title="Drag to resize · double-click to reset"
        onPointerDown={(ev) => {
          if (ev.button !== 0) return;
          ev.preventDefault();
          ev.currentTarget.setPointerCapture(ev.pointerId);
          setDragging(true);
        }}
        onPointerMove={(ev) => {
          if (!dragging) return;
          const next = fromPointer(ev.clientX);
          if (next !== null) setSplit(next);
        }}
        onPointerUp={(ev) => {
          if (!dragging) return;
          setDragging(false);
          const next = fromPointer(ev.clientX);
          save(next ?? split);
        }}
        onPointerCancel={() => {
          setDragging(false);
          setSplit(committed);
        }}
        onDoubleClick={() => save(DEFAULT_SPLIT)}
        onKeyDown={(ev) => {
          const next = splitForKey(split, ev.key, ev.shiftKey);
          if (next === null) return;
          ev.preventDefault();
          if (next !== split) save(next);
        }}
      />
    </div>
  );
}
