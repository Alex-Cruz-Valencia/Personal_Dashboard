"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  gmailLink,
  loadLabels,
  cachedTriage,
  loadTriage,
  moveReply,
  archiveReply,
  waitReply,
  type LabelInfo,
  type TriageSuggestion,
} from "@/lib/reply-actions";
import { CLASS_LABEL, groupByClass } from "@/lib/message-class";
import { referenceLabel } from "@/lib/quick-file";
import { SNOOZE_HOURS, snoozeReply } from "@/lib/reply-state";
import { oneClickAllowed } from "@/lib/triage-safety";
import type { Priority } from "@/lib/types";
import type { Theme } from "@/lib/settings";
import type { Reply } from "@/lib/types";
import { NewTaskForm, type TaskDraft } from "./NewTaskForm";
import { DraftGaps } from "./DraftGaps";
import { findPlaceholders } from "@/lib/draft-placeholders";
import { Popover } from "./Popover";

/**
 * The emails behind an attention item, with an action on each: reply (opens
 * Gmail), wait (hide for a day, this browser only), file to "Reference files" in
 * one click (when that label exists), move, archive (never trash). With AI on,
 * each email also shows one suggested action; it runs only when clicked.
 */
export function ReplyQueue({
  title,
  replies,
  anchor,
  theme,
  onClose,
  aiDraft,
  canTask,
  todayIso,
}: {
  aiDraft: boolean;
  /** Todoist is connected: "Make task" is offered. */
  canTask: boolean;
  todayIso: string;
  title: string;
  replies: Reply[];
  anchor: DOMRect;
  theme: Theme;
  onClose: () => void;
}) {
  const router = useRouter();
  const [labels, setLabels] = useState<LabelInfo[] | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [drafting, setDrafting] = useState<string | null>(null);
  const [tasking, setTasking] = useState<string | null>(null);
  // Usually already worked out in the background, so the queue opens with every suggestion showing.
  const [triage, setTriage] = useState<Map<string, TriageSuggestion | null> | null>(() =>
    aiDraft ? cachedTriage(replies.flatMap((r) => (r.id ? [r.id] : []))) : null,
  );
  const [triageError, setTriageError] = useState(false);
  // Bulk mail (promotions, newsletters, automated) is listed but not sent for AI suggestions.
  const idKey = replies.filter((r) => !r.bulk).map((r) => r.id).join(",");
  const reference = referenceLabel(labels);

  useEffect(() => {
    let alive = true;
    loadLabels().then((l) => alive && setLabels(l));
    return () => {
      alive = false;
    };
  }, []);

  // Suggestions are read-only, so they load on open (cached per page load).
  useEffect(() => {
    if (!aiDraft || !idKey) return;
    let alive = true;
    loadTriage(idKey.split(","))
      .then((m) => alive && setTriage(m))
      .catch(() => alive && setTriageError(true));
    return () => {
      alive = false;
    };
  }, [aiDraft, idKey]);

  // Everything dealt with: close rather than show an empty card.
  useEffect(() => {
    if (replies.length === 0) onClose();
  }, [replies.length, onClose]);

  const done = async (id: string, run: (id: string) => Promise<boolean>) => {
    setError(null);
    setMoving(null);
    const ok = await run(id);
    if (ok) router.refresh();
    else setError("Couldn't do that. Try again.");
  };

  const threadOf = (id: string) => replies.find((r) => r.id === id)?.threadId;
  const apply = (id: string, s: TriageSuggestion) => {
    setMoving(null);
    if (s.action === "archive") done(id, (i) => archiveReply(i, threadOf(i)));
    else if (s.action === "file" && s.label) done(id, (i) => moveReply(i, s.label as string));
    else if (s.action === "task") { setTasking(id); setDrafting(null); }
    else if (s.action === "reply") { setDrafting(id); setTasking(null); }
    else waitReply(id);
  };

  // People first, then Updates, as in Messages (R39); headings only when both kinds are here.
  const heads = groupByClass(replies).some((g) => g.group === "updates");

  return (
    <Popover anchor={anchor} theme={theme} onClose={onClose} ariaLabel={title} className="rq">
      <div className="rq__title">{title}</div>
      <ul className="rq__list">
        {groupByClass(replies).map((g) => (
        <Fragment key={g.group}>
        {heads ? (
          <li className="rq__group-head">
            <h3>
              {CLASS_LABEL[g.group]} <span className="msgs__group-n">{g.rows.length}</span>
            </h3>
          </li>
        ) : null}
        {g.rows.map((r) => {
          const id = r.id as string;
          return (
            <li key={id} className="rq__row">
              <div className="rq__top">
                <span className="rq__from">{r.from}</span>
                <span className="rq__age">{r.age}</span>
              </div>
              <div className="rq__subject">{r.subject}</div>
              <div className={`reply__note reply__note--u${r.urgency}`}>{r.note}</div>
              {aiDraft ? (
                <Suggestion
                  s={triage?.get(id) ?? null}
                  loading={triage === null && !triageError}
                  canTask={canTask}
                  oneClick={(s) => oneClickAllowed(s, r)}
                  onApply={(s) => apply(id, s)}
                />
              ) : null}
              <div className="rq__actions">
                <a className="rq__btn rq__btn--primary" href={gmailLink(id)} target="_blank" rel="noreferrer">
                  Reply in Gmail
                </a>
                {aiDraft ? (
                  <button
                    type="button"
                    className="rq__btn"
                    aria-expanded={drafting === id}
                    onClick={() => { setDrafting(drafting === id ? null : id); setTasking(null); setMoving(null); }}
                  >
                    Draft reply
                  </button>
                ) : null}
                {canTask ? (
                  <button
                    type="button"
                    className="rq__btn"
                    aria-expanded={tasking === id}
                    onClick={() => { setTasking(tasking === id ? null : id); setDrafting(null); setMoving(null); }}
                  >
                    Make task
                  </button>
                ) : null}
                <button type="button" className="rq__btn" onClick={() => waitReply(id)} title={`Hide for ${SNOOZE_HOURS} hours`}>
                  Wait a day
                </button>
                {reference ? (
                  <button
                    type="button"
                    className="rq__btn"
                    onClick={() => done(id, (i) => moveReply(i, reference.name))}
                    title={`Move to ${reference.name}`}
                  >
                    {reference.name.trim()}
                  </button>
                ) : null}
                <button type="button" className="rq__btn" onClick={() => setMoving(moving === id ? null : id)} aria-expanded={moving === id}>
                  Move…
                </button>
                <button type="button" className="rq__btn" title="Out of the inbox, kept in All Mail" onClick={() => done(id, (i) => archiveReply(i, r.threadId))}>
                  Archive
                </button>
              </div>
              {drafting === id ? (
                <DraftPanel
                  id={id}
                  fileAfter={triage?.get(id)?.action === "reply" ? triage.get(id)?.label : undefined}
                  onFile={(label) => done(id, (i) => moveReply(i, label))}
                />
              ) : null}
              {tasking === id ? (
                <TaskPanel
                  reply={r}
                  id={id}
                  ai={aiDraft}
                  autoFill={triage?.get(id)?.action === "task"}
                  todayIso={todayIso}
                  onAdded={() => {
                    router.refresh();
                  }}
                />
              ) : null}
              {moving === id ? (
                <div className="rq__move">
                  {labels === null ? <span className="rq__hint">Loading labels…</span> : null}
                  {labels?.map((l) => (
                    <button key={l.name} type="button" className="rq__chip" onClick={() => done(id, (i) => moveReply(i, l.name))}>
                      {l.name}
                    </button>
                  ))}
                  <input
                    className="rq__input"
                    value={draft}
                    placeholder="New label, press Enter"
                    aria-label="New label name"
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && draft.trim()) {
                        e.preventDefault();
                        const name = draft.trim();
                        setDraft("");
                        done(id, (i) => moveReply(i, name));
                      }
                    }}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
        </Fragment>
        ))}
      </ul>
      {error ? <p className="rq__error">{error}</p> : null}
      {triageError ? <p className="rq__hint rq__ai-note">Couldn&apos;t get AI suggestions right now.</p> : null}
    </Popover>
  );
}

const ACTION_NAME: Record<TriageSuggestion["action"], string> = {
  archive: "Archive",
  task: "Make a task",
  reply: "Reply",
  file: "File",
  leave: "Leave it",
};

const applyLabel = (s: TriageSuggestion) =>
  s.action === "file" ? `File to ${s.label}` : s.action === "reply" ? "Draft reply" : s.action === "leave" ? `Hide for ${SNOOZE_HOURS}h` : ACTION_NAME[s.action];

/** One line: what the AI would do with this email and why, plus the one click that does it. */
function Suggestion({
  s,
  loading,
  canTask,
  oneClick,
  onApply,
}: {
  s: TriageSuggestion | null;
  loading: boolean;
  canTask: boolean;
  /** Safer AI (`lib/triage-safety.ts`): clearing a real person's email takes the row's own button. */
  oneClick: (s: TriageSuggestion) => boolean;
  onApply: (s: TriageSuggestion) => void;
}) {
  if (loading) return <div className="rq__ai rq__ai--loading">Thinking about this one…</div>;
  if (!s) return null;
  const name = s.action === "file" ? `File to ${s.label}` : ACTION_NAME[s.action];
  const runnable = (s.action !== "task" || canTask) && oneClick(s);
  const yourCall = !oneClick(s);
  return (
    <div className={`rq__ai rq__ai--${s.action}`}>
      <span className="rq__ai-text">
        <span className="rq__ai-kicker" title="AI suggestion · may be wrong">Suggested:</span> <strong>{name}</strong>
        {s.action === "reply" && s.label ? <span className="rq__ai-then">, then file to {s.label}</span> : null}
        {s.reason ? <span className="rq__ai-why"> · {s.reason}</span> : null}
        {yourCall ? <span className="rq__ai-why"> · From a person, so it&apos;s your call: Archive is below.</span> : null}
      </span>
      {runnable ? (
        <button
          type="button"
          className="rq__btn rq__btn--sm"
          onClick={() => onApply(s)}
        >
          {applyLabel(s)}
        </button>
      ) : null}
    </div>
  );
}

/** "Draft reply": optional one-line steer, then an editable draft to save to Gmail. Never sends. */
export function DraftPanel({
  id,
  fileAfter,
  onFile,
}: {
  id: string;
  /** The label triage suggested filing under once the reply is drafted. */
  fileAfter?: string;
  onFile: (label: string) => void;
}) {
  const [note, setNote] = useState("");
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"idle" | "drafting" | "ready" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const spots = findPlaceholders(text);

  const generate = async () => {
    setError(null);
    setPhase("drafting");
    try {
      const res = await fetch(`/api/replies/${id}/draft`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ note }),
      });
      const body = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok || !body.text) throw new Error(body.error || "Couldn't draft that.");
      setText(body.text);
      setPhase("ready");
    } catch (e) {
      setError((e as Error).message);
      setPhase(text ? "ready" : "idle");
    }
  };

  const save = async () => {
    setError(null);
    setPhase("saving");
    try {
      const res = await fetch(`/api/replies/${id}/draft/save`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error || "Couldn't save the draft.");
      setUrl(body.url);
      setPhase("saved");
    } catch (e) {
      setError((e as Error).message);
      setPhase("ready");
    }
  };

  return (
    <div className="rq__draft">
      {phase === "idle" || phase === "drafting" ? (
        <>
          <input
            className="rq__input"
            value={note}
            maxLength={300}
            placeholder="What should it say? (optional)"
            aria-label="What the reply should say"
            disabled={phase === "drafting"}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                generate();
              }
            }}
          />
          <button type="button" className="rq__btn rq__btn--primary" disabled={phase === "drafting"} onClick={generate}>
            {phase === "drafting" ? "Drafting…" : "Write draft"}
          </button>
        </>
      ) : (
        <>
          <textarea
            className="rq__text"
            value={text}
            rows={7}
            maxLength={8000}
            aria-label="Draft reply"
            ref={area}
            aria-invalid={spots.length ? true : undefined}
            onChange={(e) => setText(e.target.value)}
            disabled={phase === "saving" || phase === "saved"}
          />
          {phase === "saved" ? null : <DraftGaps spots={spots} textarea={area} />}
          <p className="rq__hint">AI draft. Read it before you send; nothing is sent from here.</p>
          <div className="rq__actions">
            {phase === "saved" && url ? (
              <>
                <a className="rq__btn rq__btn--primary" href={url} target="_blank" rel="noreferrer">
                  Saved. Open in Gmail drafts
                </a>
                {fileAfter ? (
                  <button type="button" className="rq__btn" onClick={() => onFile(fileAfter)}>
                    File to {fileAfter}
                  </button>
                ) : null}
              </>
            ) : (
              <button type="button" className="rq__btn rq__btn--primary" disabled={phase === "saving" || !text.trim() || spots.length > 0} onClick={save}>
                {phase === "saving" ? "Saving…" : "Save to Gmail drafts"}
              </button>
            )}
            {phase === "saved" ? null : (
              <button type="button" className="rq__btn" disabled={phase === "saving"} onClick={generate}>
                Redo
              </button>
            )}
          </div>
        </>
      )}
      {error ? <p className="rq__error">{error}</p> : null}
    </div>
  );
}

const DONE_HOURS = 24 * 30;

/** The task's starting title when nothing smarter is available. */
export function defaultTaskTitle(r: Reply): string {
  const who = r.from.split(/[\s<]/)[0] || r.from;
  const subject = r.subject.replace(/^((re|fwd?):\s*)+/i, "").trim();
  return `Reply to ${who}: ${subject}`.slice(0, 140);
}

/**
 * "Make task": a few editable fields (title, priority, due date), optionally
 * filled in by the AI from the email, then one click to add it to Todoist.
 * Nothing is written until that click.
 */
function TaskPanel({
  reply,
  id,
  ai,
  autoFill,
  todayIso,
  onAdded,
}: {
  reply: Reply;
  id: string;
  ai: boolean;
  /** Triage suggested a task: fill the fields from the email right away. */
  autoFill?: boolean;
  todayIso: string;
  onAdded: () => void;
}) {
  const [hide, setHide] = useState(true);
  const [saved, setSaved] = useState(false);

  const fill = async (): Promise<Partial<TaskDraft>> => {
    const res = await fetch(`/api/replies/${id}/task`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ today: todayIso }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      suggestion?: { content: string; priority: Priority; dueDate: string | null };
      error?: string;
    };
    if (!res.ok || !body.suggestion) throw new Error(body.error || "Couldn't read a task from that.");
    // The email task reader answers on the dashboard's three levels; "someday" is plain P4.
    return { content: body.suggestion.content, priority: body.suggestion.priority === 3 ? 4 : body.suggestion.priority, due: body.suggestion.dueDate ?? "" };
  };

  if (saved) return <p className="rq__hint rq__saved">Added to Todoist.</p>;
  return (
    <div className="rq__draft rq__task">
      <NewTaskForm
        todayIso={todayIso}
        initial={{
          content: defaultTaskTitle(reply),
          description: `From ${reply.from}: ${reply.subject}\n${gmailLink(id)}`,
        }}
        submitLabel="Add to Todoist"
        onFill={ai ? fill : undefined}
        autoFill={ai && autoFill}
        extra={
          <>
            <label className="rq__check">
              <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
              Take this email off my list
            </label>
            {ai ? <p className="rq__hint">AI fills in the fields; check them before adding.</p> : null}
          </>
        }
        onAdded={() => {
          setSaved(true);
          // Off the pending list (this browser only; the email itself is untouched in Gmail).
          if (hide) snoozeReply(id, DONE_HOURS);
          onAdded();
        }}
      />
    </div>
  );
}
