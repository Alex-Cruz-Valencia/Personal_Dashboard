"use client";

import { useState } from "react";
import { labBlocker, outcomeName, wouldDo, type LabEntry } from "@/lib/clarify-lab";
import type { ShapeProps } from "./ClarifyLab";
import { hasTitle, OutcomeFields, OutcomeSelect, sourceLabel, SourceText, useDrafts, Why } from "./parts";

/** Rows My day already shows, so the Inbox items sit among real work as they would (sample, read-only). */
const TODAY_TASKS = ["Finish lab report draft", "Pick up prescription", "Email Prof. Okafor about the extension"];
const TODAY_MAIL = [
  { from: "Maya", text: "Are we still on for Friday?" },
  { from: "Bank", text: "Your statement is ready" },
];

/**
 * Shape 3, "in place": no Clarify mode. Inbox tasks sit in the task card and to-do emails and notes in
 * Messages, each carrying the AI's suggestion as one line with ✓ to take it. Clicking the row opens a
 * small editor right there. Tests whether a separate mode is the problem.
 */
export function LabInPlace({ entries, ctx, onDone, onLater }: ShapeProps) {
  const drafts = useDrafts(entries);
  const [open, setOpen] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const tasks = entries.filter((e) => e.item.kind === "task");
  const mail = entries.filter((e) => e.item.kind !== "task");

  const finish = (e: LabEntry) => {
    const d = drafts.get(e);
    const why = labBlocker(d);
    if (why) {
      setErrors((x) => ({ ...x, [e.item.id]: why }));
      setOpen(e.item.id);
      return;
    }
    if (open === e.item.id) setOpen(null);
    onDone(e.item.id, d);
  };

  const row = (e: LabEntry) => {
    const d = drafts.get(e);
    const isOpen = open === e.item.id;
    const patch = (p: Parameters<typeof drafts.patch>[1]) => {
      setErrors((x) => ({ ...x, [e.item.id]: "" }));
      drafts.patch(e, p);
    };
    return (
      <li key={e.item.id} className={`lab-ip__row${isOpen ? " is-open" : ""}`}>
        <div className="lab-ip__line">
          <span className="lab-ip__dot" aria-hidden />
          <button type="button" className="lab-ip__title" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : e.item.id)}>
            {e.item.title}
          </button>
          <span className="lab-ip__tag">{e.item.kind === "task" ? "Inbox" : sourceLabel(e.item)}</span>
        </div>
        {!isOpen ? (
          <div className="lab-ip__suggest">
            <span className="lab-ip__ai">AI</span>
            <span className="lab-ip__what">{labBlocker(d) ? `${outcomeName(d.outcome, e.item)}: ${labBlocker(d)?.toLowerCase()}` : wouldDo(e.item, d, ctx)}</span>
            <button type="button" className="lab-ip__ok" aria-label={labBlocker(d) ? `${labBlocker(d)}: open it` : `Do it: ${wouldDo(e.item, d, ctx)}`} title={labBlocker(d) ?? "Do it"} onClick={() => finish(e)}>
              ✓
            </button>
            <button type="button" className="lab-link" onClick={() => setOpen(e.item.id)}>
              Edit
            </button>
          </div>
        ) : (
          <div className="lab-ip__edit">
            <SourceText entry={e} onTitle={hasTitle(d.outcome) ? (title) => patch({ title }) : undefined} />
            {hasTitle(d.outcome) ? (
              <input
                className="lab-ip__input"
                aria-label="Title"
                value={d.title}
                autoFocus
                onChange={(ev) => patch({ title: ev.target.value })}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter") {
                    ev.preventDefault();
                    finish(e);
                  } else if (ev.key === "Escape") setOpen(null);
                }}
              />
            ) : null}
            <div className="lab-row">
              <OutcomeSelect entry={e} value={d.outcome} onChange={(o) => drafts.pick(e, o)} />
              <OutcomeFields entry={e} d={d} ctx={ctx} patch={patch} compact />
            </div>
            {errors[e.item.id] ? (
              <p className="lab-error" role="alert">
                {errors[e.item.id]}
              </p>
            ) : null}
            <Why entry={e} />
            <div className="lab-ed__actions">
              <button type="button" className="lab-btn lab-btn--go" onClick={() => finish(e)}>
                {outcomeName(d.outcome, e.item)}
              </button>
              <button type="button" className="lab-link" onClick={() => onLater(e.item.id)}>
                Later
              </button>
              <button type="button" className="lab-link" onClick={() => setOpen(null)}>
                Close
              </button>
            </div>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="lab-ip">
      <section className="lab-ip__card" aria-label="Tasks">
        <h2 className="lab-ip__head">Tasks</h2>
        <ul className="lab-ip__rows">
          {TODAY_TASKS.map((t) => (
            <li key={t} className="lab-ip__row lab-ip__row--plain">
              <div className="lab-ip__line">
                <span className="lab-ip__ring" aria-hidden />
                <span>{t}</span>
              </div>
            </li>
          ))}
        </ul>
        {tasks.length ? (
          <>
            <h3 className="lab-ip__sub">Inbox · {tasks.length} to sort</h3>
            <ul className="lab-ip__rows">{tasks.map(row)}</ul>
          </>
        ) : null}
      </section>
      <section className="lab-ip__card" aria-label="Messages">
        <h2 className="lab-ip__head">Messages</h2>
        <ul className="lab-ip__rows">
          {TODAY_MAIL.map((m) => (
            <li key={m.text} className="lab-ip__row lab-ip__row--plain">
              <div className="lab-ip__line">
                <b>{m.from}</b>
                <span>{m.text}</span>
              </div>
            </li>
          ))}
        </ul>
        {mail.length ? (
          <>
            <h3 className="lab-ip__sub">To-do label and notes · {mail.length} to sort</h3>
            <ul className="lab-ip__rows">{mail.map(row)}</ul>
          </>
        ) : null}
      </section>
    </div>
  );
}
