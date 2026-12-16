"use client";

import type { RefObject } from "react";
import type { Placeholder } from "@/lib/draft-placeholders";

/**
 * Under a reply draft: the spots still to fill in ("[new date]", "{name}", TODO…), highlighted.
 * Clicking one selects it in the draft so typing replaces it. While any are left, Save is off
 * (and the save route refuses too), so a half-written draft never reaches Gmail.
 */
export function DraftGaps({ spots, textarea }: { spots: Placeholder[]; textarea: RefObject<HTMLTextAreaElement | null> }) {
  if (!spots.length) return null;
  const pick = (p: Placeholder) => {
    const el = textarea.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(p.start, p.end);
  };
  return (
    <div className="rq__gaps" role="status">
      <span className="rq__gaps-lead">Fill in {spots.length === 1 ? "this spot" : `these ${spots.length} spots`} before saving:</span>
      {spots.map((p) => (
        <button key={`${p.start}:${p.text}`} type="button" className="rq__gap" onClick={() => pick(p)} title="Select it in the draft">
          {p.text}
        </button>
      ))}
    </div>
  );
}
