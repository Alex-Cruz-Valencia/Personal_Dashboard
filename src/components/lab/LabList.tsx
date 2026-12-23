"use client";

import { useState } from "react";
import { labBlocker, type LabEntry } from "@/lib/clarify-lab";
import type { ShapeProps } from "./ClarifyLab";
import { hasTitle, OutcomeFields, OutcomeSelect, sourceLabel, SourceText, useDrafts, Why } from "./parts";

/**
 * Shape 2, "list mode": the whole queue at once, one Todoist-like row per item. The title is a plain
 * input; the AI's outcome and project sit beside it as selects. Enter on a row finishes it, ↑/↓ move
 * between titles, and "Finish all ready" takes every row that needs nothing more.
 */
export function LabList({ entries, ctx, onDone, onLater }: ShapeProps) {
  const drafts = useDrafts(entries);
  const [open, setOpen] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const ready = entries.filter((e) => !labBlocker(drafts.get(e)));

  const finish = (e: LabEntry) => {
    const d = drafts.get(e);
    const why = labBlocker(d);
    if (why) {
      setErrors((x) => ({ ...x, [e.item.id]: why }));
      return;
    }
    onDone(e.item.id, d);
  };
  const focusRow = (i: number) => document.querySelectorAll<HTMLElement>(".lab-list__title")[i]?.focus();

  return (
    <div className="lab-list">
      <div className="lab-list__bar">
        <span className="lab-hint">Enter finishes a row · ↑ / ↓ move · Tab reaches the row&apos;s fields</span>
        <button type="button" className="lab-btn" disabled={!ready.length} onClick={() => ready.forEach((e) => onDone(e.item.id, drafts.get(e)))}>
          Finish all ready ({ready.length})
        </button>
      </div>
      <ul className="lab-list__rows">
        {entries.map((e, i) => {
          const d = drafts.get(e);
          const why = errors[e.item.id];
          const patch = (p: Parameters<typeof drafts.patch>[1]) => {
            setErrors((x) => ({ ...x, [e.item.id]: "" }));
            drafts.patch(e, p);
          };
          return (
            <li key={e.item.id} className={`lab-list__row${labBlocker(d) ? " is-blocked" : ""}`} data-outcome={d.outcome}>
              <button type="button" className="lab-list__done" aria-label={`Finish “${d.title || e.item.title}”`} title={labBlocker(d) ?? "Finish"} onClick={() => finish(e)} />
              <div className="lab-list__body">
                <div className="lab-list__line">
                  {hasTitle(d.outcome) ? (
                    <input
                      className="lab-list__title"
                      aria-label="Title"
                      value={d.title}
                      onChange={(ev) => patch({ title: ev.target.value })}
                      onKeyDown={(ev) => {
                        if (ev.key === "Enter") {
                          ev.preventDefault();
                          finish(e);
                        } else if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
                          ev.preventDefault();
                          focusRow(i + (ev.key === "ArrowDown" ? 1 : -1));
                        }
                      }}
                    />
                  ) : (
                    <span className="lab-list__title lab-list__title--fixed" tabIndex={0} onKeyDown={(ev) => ev.key === "Enter" && finish(e)}>
                      {e.item.title}
                    </span>
                  )}
                  <button type="button" className="lab-link lab-list__more" aria-expanded={open === e.item.id} onClick={() => setOpen(open === e.item.id ? null : e.item.id)}>
                    {open === e.item.id ? "Less" : "Source"}
                  </button>
                </div>
                <div className="lab-row lab-list__fields">
                  <OutcomeSelect entry={e} value={d.outcome} onChange={(o) => drafts.pick(e, o)} />
                  <OutcomeFields entry={e} d={d} ctx={ctx} patch={patch} compact />
                  <span className="lab-list__src">
                    {sourceLabel(e.item)} · was “{e.item.title}”
                  </span>
                  <button type="button" className="lab-link" onClick={() => onLater(e.item.id)}>
                    Later
                  </button>
                </div>
                {why ? (
                  <p className="lab-error" role="alert">
                    {why}
                  </p>
                ) : null}
                {open === e.item.id ? (
                  <SourceText entry={e} onTitle={hasTitle(d.outcome) ? (title) => patch({ title }) : undefined}>
                    <Why entry={e} />
                  </SourceText>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
