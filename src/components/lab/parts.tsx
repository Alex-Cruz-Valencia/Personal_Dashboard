"use client";

import { useState, type ReactNode } from "react";
import { SAMPLE_NOTE_CHOICES } from "@/lib/clarify-sample";
import { draftFrom, labBlocker, labOutcomes, outcomeName, switchOutcome, type LabDraft, type LabEntry, type LabOutcome } from "@/lib/clarify-lab";
import type { ClarifyItem } from "@/lib/types";
import type { ShapeProps } from "./ClarifyLab";

/** Gmail labels the lab offers for File (a real account offers its own). */
export const LAB_MAIL_LABELS = ["Reference", "Receipts", "School/Admin"];
export const fileChoices = (item: Pick<ClarifyItem, "kind">) => (item.kind === "note" ? SAMPLE_NOTE_CHOICES.types : LAB_MAIL_LABELS);

/** How long an item has sat, from the run's start (so it never changes mid-run). */
export function ageText(addedAt: number, at: number): string {
  const days = Math.floor((at - addedAt) / 86_400_000);
  return days < 1 ? "today" : days === 1 ? "1 day" : `${days} days`;
}

export function sourceLabel(item: Pick<ClarifyItem, "kind" | "account">): string {
  if (item.kind === "note") return "Notion";
  if (item.kind === "task") return "Todoist Inbox";
  return item.account === "school" ? "School email" : item.account === "work" ? "Work email" : "Email";
}

/**
 * Every item's draft, kept by id, plus which titles were typed by hand (switching the outcome
 * keeps a hand-typed title, as the real Clarify now does).
 */
export function useDrafts(entries: LabEntry[]) {
  const [drafts, setDrafts] = useState<Record<string, LabDraft>>(() => Object.fromEntries(entries.map((e) => [e.item.id, draftFrom(e)])));
  const [typed, setTyped] = useState<ReadonlySet<string>>(() => new Set());
  const get = (e: LabEntry) => drafts[e.item.id] ?? draftFrom(e);
  const patch = (e: LabEntry, p: Partial<LabDraft>) => {
    if ("title" in p) setTyped((t) => new Set(t).add(e.item.id));
    setDrafts((d) => ({ ...d, [e.item.id]: { ...(d[e.item.id] ?? draftFrom(e)), ...p } }));
  };
  const pick = (e: LabEntry, o: LabOutcome) => setDrafts((d) => ({ ...d, [e.item.id]: switchOutcome(d[e.item.id] ?? draftFrom(e), o, e.s, typed.has(e.item.id)) }));
  return { get, patch, pick };
}

/** The outcome as a native select: one tab stop, typeahead by first letter, works the same on a phone. */
export function OutcomeSelect({ entry, value, onChange, className = "" }: { entry: LabEntry; value: LabOutcome; onChange: (o: LabOutcome) => void; className?: string }) {
  return (
    <select className={`lab-sel lab-sel--outcome ${className}`} data-outcome={value} aria-label="What it becomes" value={value} onChange={(e) => onChange(e.target.value as LabOutcome)}>
      {labOutcomes(entry.item).map((o) => (
        <option key={o} value={o}>
          {outcomeName(o, entry.item)}
        </option>
      ))}
    </select>
  );
}

export function ProjectSelect({ ctx, value, sectionId, onChange }: { ctx: ShapeProps["ctx"]; value: string; sectionId: string; onChange: (projectId: string, sectionId: string) => void }) {
  const homes = ctx.projects.filter((p) => !p.inbox && p.name !== "Waiting on" && p.name !== "Someday");
  return (
    <select
      className={`lab-sel${value ? "" : " is-missing"}`}
      aria-label="Project"
      value={sectionId ? `${value}/${sectionId}` : value}
      onChange={(e) => {
        const [p, s = ""] = e.target.value.split("/");
        onChange(p, s);
      }}
    >
      <option value="">Project…</option>
      {homes.map((p) => [
        <option key={p.id} value={p.id}>
          # {p.name}
        </option>,
        ...ctx.sections
          .filter((s) => s.projectId === p.id)
          .map((s) => (
            <option key={s.id} value={`${p.id}/${s.id}`}>
              {"\u00a0\u00a0\u00a0"}
              {p.name} / {s.name}
            </option>
          )),
      ])}
    </select>
  );
}

/** The fields one outcome needs, as plain inputs (the task outcome's full editor is the composer, in the editor shape). */
export function OutcomeFields({ entry, d, ctx, patch, compact }: { entry: LabEntry; d: LabDraft; ctx: ShapeProps["ctx"]; patch: (p: Partial<LabDraft>) => void; compact?: boolean }) {
  switch (d.outcome) {
    case "task":
      return (
        <>
          <ProjectSelect ctx={ctx} value={d.projectId} sectionId={d.sectionId} onChange={(projectId, sectionId) => patch({ projectId, sectionId })} />
          <input className="lab-in lab-in--date" type="date" aria-label="Due" value={d.due.slice(0, 10)} onChange={(e) => patch({ due: e.target.value })} />
          {compact ? null : (
            <select className="lab-sel" aria-label="Priority" value={d.priority} onChange={(e) => patch({ priority: Number(e.target.value) as LabDraft["priority"] })}>
              {[1, 2, 3, 4].map((p) => (
                <option key={p} value={p}>
                  P{p}
                </option>
              ))}
            </select>
          )}
        </>
      );
    case "event":
      return (
        <>
          <input className="lab-in lab-in--date" type="date" aria-label="Date" value={d.date} onChange={(e) => patch({ date: e.target.value })} />
          <input className="lab-in lab-in--time" type="time" aria-label="Starts" value={d.start} onChange={(e) => patch({ start: e.target.value })} />
          <span className="lab-dash">–</span>
          <input className="lab-in lab-in--time" type="time" aria-label="Ends" value={d.end} onChange={(e) => patch({ end: e.target.value })} />
        </>
      );
    case "waiting":
      return <input className="lab-in" placeholder="Who has it?" aria-label="Who has it" value={d.who} onChange={(e) => patch({ who: e.target.value })} />;
    case "file":
      return (
        <select className={`lab-sel${d.label ? "" : " is-missing"}`} aria-label={entry.item.kind === "note" ? "Type" : "Label"} value={d.label} onChange={(e) => patch({ label: e.target.value })}>
          <option value="">{entry.item.kind === "note" ? "Type…" : "Label…"}</option>
          {fileChoices(entry.item).map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      );
    default:
      return null;
  }
}

/** Does it take a title? Reply, Done, File and Let go keep the item's own. */
export const hasTitle = (o: LabOutcome) => o === "task" || o === "event" || o === "waiting" || o === "someday";

/**
 * The item's own words. Selecting part of them offers "Use as title" (B-23: the email already
 * says what the task is; picking it is faster than retyping it).
 */
export function SourceText({ entry, onTitle, children }: { entry: LabEntry; onTitle?: (t: string) => void; children?: ReactNode }) {
  const [sel, setSel] = useState("");
  const text = entry.item.detail?.trim();
  if (!text && !children) return null;
  const grab = () => {
    const t = window.getSelection()?.toString().replace(/\s+/g, " ").trim() ?? "";
    setSel(t.length >= 3 && t.length <= 160 ? t : "");
  };
  return (
    <div className="lab-source">
      {entry.item.from ? <p className="lab-source__from">From {entry.item.from}</p> : null}
      {text ? (
        <p className="lab-source__text" onMouseUp={grab} onKeyUp={grab} onTouchEnd={grab}>
          {text}
        </p>
      ) : null}
      {sel && onTitle ? (
        <button
          type="button"
          className="lab-link lab-source__use"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onTitle(sel.charAt(0).toUpperCase() + sel.slice(1).replace(/[.?!]+$/, ""));
            setSel("");
            window.getSelection()?.removeAllRanges();
          }}
        >
          Use “{sel.length > 48 ? `${sel.slice(0, 46)}…` : sel}” as the title
        </button>
      ) : null}
      {children}
    </div>
  );
}

/** The AI's one-line reason, quiet. */
export function Why({ entry }: { entry: LabEntry }) {
  return entry.s?.reason ? <p className="lab-why">AI: {entry.s.reason}</p> : null;
}

export { labBlocker };
