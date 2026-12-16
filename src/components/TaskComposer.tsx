"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { loadTaskMeta, type TaskMeta } from "@/lib/task-meta";
import {
  dateChip,
  dateTone,
  deadlineChip,
  deadlineShortcuts,
  dueDay,
  dueTime,
  monthGrid,
  monthName,
  repeatOptions,
  shiftMonth,
} from "@/lib/task-composer";
import { IconCouch, IconDeadline, IconFlag, IconNextWeek, IconNoDate, IconSection, IconSun, IconToday, quickDates, type TodoistP } from "./TaskMenu";

/**
 * A task the way Todoist's quick add shows it: the name and description, then a row of chips —
 * Date, Deadline, Priority, Labels, Duration and the project — each opening its own small menu.
 * A set chip shows its value in color with an × to clear it. It writes nothing itself: every change
 * goes to `onChange`, and the parent adds or saves the task on submit (Enter in the name, or the
 * arrow). Used wherever a task is made or a suggested task is reviewed, so they all look alike.
 */

export interface ComposerTask {
  content: string;
  description: string;
  /** "YYYY-MM-DD", "YYYY-MM-DD HH:MM", typed text ("every mon"), or "". */
  due: string;
  deadline: string;
  priority: TodoistP;
  projectId: string;
  sectionId: string;
  labels: string[];
  duration: number | null;
}

type Pop = "date" | "deadline" | "priority" | "labels" | "duration" | "project" | null;

interface Props {
  value: ComposerTask;
  onChange: (patch: Partial<ComposerTask>) => void;
  todayIso: string;
  onSubmit: () => void;
  onCancel?: () => void;
  submitLabel: string;
  /** A second, quieter way to add (e.g. "Add task only" beside "Add task and archive"). */
  alt?: { label: string; onClick: () => void };
  /** Inbox isn't an answer here (Clarify): it's left off the list and the chip asks for a project. */
  needsProject?: boolean;
  /** Labels the task already has, which stay (shown checked, not removable here). */
  fixedLabels?: string[];
  /** The repeat the task already has, shown on the date chip. */
  recurring?: string;
  disabled?: boolean;
  busy?: boolean;
  autoFocus?: boolean;
  /** Below the chips, above the buttons. */
  footer?: ReactNode;
}

const DURATIONS = [5, 10, 15, 30, 45, 60, 90, 120, 180, 240];
const minutes = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`);

export function TaskComposer({
  value: v,
  onChange,
  todayIso,
  onSubmit,
  onCancel,
  submitLabel,
  alt,
  needsProject,
  fixedLabels = [],
  recurring,
  disabled,
  busy,
  autoFocus,
  footer,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const desc = useRef<HTMLTextAreaElement>(null);
  const [pop, setPop] = useState<Pop>(null);
  const [meta, setMeta] = useState<TaskMeta>({ projects: [], labels: [] });

  useEffect(() => {
    let alive = true;
    loadTaskMeta().then((m) => alive && setMeta(m));
    return () => {
      alive = false;
    };
  }, []);

  // One menu at a time; a click outside or Escape closes it (Escape doesn't close what's around it).
  useEffect(() => {
    if (!pop) return;
    const down = (e: PointerEvent) => {
      if (!root.current?.querySelector(".tcomp__pop")?.contains(e.target as Node) && !(e.target as HTMLElement).closest?.(".tcomp__chip")) setPop(null);
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [pop]);

  // The description grows with what's written, like Todoist's.
  useEffect(() => {
    const el = desc.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [v.description]);

  const toggle = (p: Pop) => setPop((cur) => (cur === p ? null : p));
  const set = (patch: Partial<ComposerTask>, close = true) => {
    onChange(patch);
    if (close) setPop(null);
  };
  const off = disabled || busy;

  const project = meta.projects.find((p) => p.id === v.projectId);
  const section = meta.sections?.find((s) => s.id === v.sectionId);
  const inbox = meta.projects.find((p) => p.inbox);
  const place = project ? (section ? `${project.name} / ${section.name}` : project.name) : needsProject ? "Choose a project" : (inbox?.name ?? "Inbox");
  const day = dueDay(v.due);
  const labels = [...fixedLabels, ...v.labels.filter((l) => !fixedLabels.includes(l))];
  const ready = v.content.trim() && (!needsProject || v.projectId);

  return (
    <div
      ref={root}
      className={`tcomp${off ? " is-off" : ""}`}
      onKeyDown={(e) => {
        if (e.key === "Escape" && pop) {
          e.preventDefault();
          e.stopPropagation();
          setPop(null);
        }
      }}
    >
      <input
        className="tcomp__name"
        value={v.content}
        maxLength={500}
        placeholder="Task name"
        aria-label="Task name"
        disabled={off}
        autoFocus={autoFocus}
        onChange={(e) => onChange({ content: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (ready) onSubmit();
          }
        }}
      />
      <textarea
        ref={desc}
        className="tcomp__desc"
        rows={1}
        value={v.description}
        maxLength={4000}
        placeholder="Description"
        aria-label="Description"
        disabled={off}
        onChange={(e) => onChange({ description: e.target.value })}
      />

      <div className="tcomp__chips" role="group" aria-label="Task details">
        <Chip
          on={Boolean(v.due)}
          open={pop === "date"}
          tone={day ? dateTone(day, todayIso) : "later"}
          icon={day ? <IconToday day={Number(day.slice(8))} /> : <IconCalendar />}
          label={v.due ? `${dateChip(v.due, todayIso)}${recurring ? " ↻" : ""}` : "Date"}
          onOpen={() => toggle("date")}
          onClear={() => set({ due: "" })}
          clearLabel="Remove date"
          disabled={off}
        >
          {pop === "date" ? (
            <DateMenu
              due={v.due}
              todayIso={todayIso}
              recurring={recurring}
              onPick={(due, close) => set({ due }, close)}
            />
          ) : null}
        </Chip>

        <Chip
          on={Boolean(v.deadline)}
          open={pop === "deadline"}
          tone="deadline"
          icon={<IconDeadline />}
          label={v.deadline ? deadlineChip(v.deadline, todayIso) : "Deadline"}
          onOpen={() => toggle("deadline")}
          onClear={() => set({ deadline: "" })}
          clearLabel="Remove deadline"
          disabled={off}
        >
          {pop === "deadline" ? <DeadlineMenu due={v.due} deadline={v.deadline} todayIso={todayIso} onPick={(deadline) => set({ deadline })} /> : null}
        </Chip>

        <Chip
          on={v.priority < 4}
          open={pop === "priority"}
          tone={`p${v.priority}`}
          icon={<IconFlag filled={v.priority < 4} />}
          label={v.priority < 4 ? `P${v.priority}` : "Priority"}
          onOpen={() => toggle("priority")}
          onClear={() => set({ priority: 4 })}
          clearLabel="Remove priority"
          disabled={off}
        >
          {pop === "priority" ? (
            <div className="tcomp__pop tcomp__pop--narrow" role="menu">
              {([1, 2, 3, 4] as TodoistP[]).map((p) => (
                <button key={p} type="button" role="menuitemradio" aria-checked={v.priority === p} className="tcomp__row" onClick={() => set({ priority: p })}>
                  <span className={`tcomp__ico tcomp__flag--p${p}`}>
                    <IconFlag filled={p < 4} />
                  </span>
                  <span className="tcomp__row-label">Priority {p}</span>
                  {v.priority === p ? <span className="tcomp__check">✓</span> : null}
                </button>
              ))}
            </div>
          ) : null}
        </Chip>

        <Chip
          on={labels.length > 0}
          open={pop === "labels"}
          tone="label"
          icon={<IconTag />}
          label={labels.length ? labels.map((l) => `@${l}`).join(" ") : "Labels"}
          onOpen={() => toggle("labels")}
          onClear={v.labels.some((l) => !fixedLabels.includes(l)) ? () => set({ labels: [] }) : undefined}
          clearLabel="Remove the added labels"
          disabled={off}
        >
          {pop === "labels" ? (
            <LabelMenu all={meta.labels} chosen={labels} fixed={fixedLabels} onChange={(next) => set({ labels: next.filter((l) => !fixedLabels.includes(l)) }, false)} />
          ) : null}
        </Chip>

        <Chip
          on={Boolean(v.duration)}
          open={pop === "duration"}
          tone="label"
          icon={<IconClock />}
          label={v.duration ? minutes(v.duration) : "Duration"}
          onOpen={() => toggle("duration")}
          onClear={() => set({ duration: null })}
          clearLabel="Remove duration"
          disabled={off}
        >
          {pop === "duration" ? (
            <div className="tcomp__pop tcomp__pop--narrow" role="menu">
              {[...new Set([...DURATIONS, ...(v.duration ? [v.duration] : [])])]
                .sort((a, b) => a - b)
                .map((m) => (
                  <button key={m} type="button" role="menuitemradio" aria-checked={v.duration === m} className="tcomp__row" onClick={() => set({ duration: m })}>
                    <span className="tcomp__row-label">{minutes(m)}</span>
                    {v.duration === m ? <span className="tcomp__check">✓</span> : null}
                  </button>
                ))}
            </div>
          ) : null}
        </Chip>
      </div>

      {v.duration && !dueTime(v.due) ? <p className="tcomp__hint tcomp__hint--inline">Todoist keeps a duration only on tasks with a time. Add one under Date.</p> : null}
      {footer}

      <div className="tcomp__foot">
        <div className="tcomp__chipwrap">
          <button
            type="button"
            className={`tcomp__project${!project && needsProject ? " is-missing" : ""}`}
            aria-haspopup="menu"
            aria-expanded={pop === "project"}
            disabled={off}
            onClick={() => toggle("project")}
          >
            {project ? <span className="tcomp__hash" style={{ color: project.color }}>#</span> : <IconInbox />}
            <span>{place}</span>
            <span className="tcomp__caret" aria-hidden="true">▾</span>
          </button>
          {pop === "project" ? (
            <ProjectMenu
              meta={meta}
              needsProject={needsProject}
              current={{ projectId: v.projectId, sectionId: v.sectionId }}
              onPick={(to) => set(to)}
            />
          ) : null}
        </div>
        <div className="tcomp__send">
          {onCancel ? (
            <button type="button" className="tcomp__cancel" disabled={busy} onClick={onCancel}>
              Cancel
            </button>
          ) : null}
          {alt ? (
            <button type="button" className="tcomp__cancel" disabled={off || !ready || busy} onClick={alt.onClick}>
              {alt.label}
            </button>
          ) : null}
          <button type="button" className="tcomp__add" disabled={off || !ready} onClick={onSubmit} title={needsProject && !v.projectId ? "Choose a project first" : "Enter"}>
            {busy ? "Saving…" : submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- chips ---------- */

function Chip({
  on,
  open,
  tone,
  icon,
  label,
  onOpen,
  onClear,
  clearLabel,
  disabled,
  children,
}: {
  on: boolean;
  open: boolean;
  tone: string;
  icon: ReactNode;
  label: string;
  onOpen: () => void;
  onClear?: () => void;
  clearLabel: string;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="tcomp__chipwrap">
      <span className={`tcomp__chip${on ? ` is-set tcomp__tone--${tone}` : ""}${open ? " is-open" : ""}`}>
        <button type="button" className="tcomp__chip-main" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={onOpen}>
          <span className="tcomp__ico">{icon}</span>
          <span className="tcomp__chip-text">{label}</span>
        </button>
        {on && onClear ? (
          <button type="button" className="tcomp__chip-x" aria-label={clearLabel} title={clearLabel} disabled={disabled} onClick={onClear}>
            ×
          </button>
        ) : null}
      </span>
      {children}
    </div>
  );
}

/* ---------- menus ---------- */

function DateMenu({ due, todayIso, recurring, onPick }: { due: string; todayIso: string; recurring?: string; onPick: (due: string, close: boolean) => void }) {
  const day = dueDay(due);
  const time = dueTime(due);
  const [text, setText] = useState("");
  const [showTime, setShowTime] = useState(Boolean(time));
  const [showRepeat, setShowRepeat] = useState(false);
  const withTime = (d: string) => (time ? `${d} ${time}` : d);
  return (
    <div className="tcomp__pop" role="dialog" aria-label="Date">
      <input
        className="tcomp__type"
        placeholder={day ? dateChip(due, todayIso) : "Type a date"}
        value={text}
        autoFocus
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && text.trim()) {
            e.preventDefault();
            onPick(text.trim(), true);
          }
        }}
      />
      {text.trim() ? <p className="tcomp__hint">Enter to use “{text.trim()}”. Todoist reads it, e.g. “fri 3pm” or “every mon”.</p> : null}
      {recurring ? <p className="tcomp__hint">Repeats {recurring}.</p> : null}
      <div className="tcomp__list">
        {quickDates(todayIso).map((d) => (
          <button key={d.key} type="button" className={`tcomp__row${d.date === day ? " is-on" : ""}`} onClick={() => onPick(withTime(d.date), true)}>
            <span className={`tcomp__ico tcomp__date--${d.key}`}>
              {d.key === "today" ? <IconToday day={Number(todayIso.slice(8))} /> : d.key === "tomorrow" ? <IconSun /> : d.key === "weekend" ? <IconCouch /> : <IconNextWeek />}
            </span>
            <span className="tcomp__row-label">{d.label}</span>
            <span className="tcomp__row-meta">{new Date(`${d.date}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" })}</span>
          </button>
        ))}
        {due ? (
          <button type="button" className="tcomp__row" onClick={() => onPick("", true)}>
            <span className="tcomp__ico">
              <IconNoDate />
            </span>
            <span className="tcomp__row-label">No date</span>
          </button>
        ) : null}
      </div>
      <Calendar todayIso={todayIso} selected={day} onPick={(d) => onPick(withTime(d), !showTime)} />
      <div className="tcomp__pop-foot">
        {showTime ? (
          <label className="tcomp__time">
            <IconClock />
            <input
              type="time"
              value={time}
              onChange={(e) => onPick(e.target.value ? `${day ?? todayIso} ${e.target.value}` : (day ?? ""), false)}
            />
          </label>
        ) : (
          <button type="button" className="tcomp__foot-btn" onClick={() => setShowTime(true)}>
            <IconClock /> Time
          </button>
        )}
        <button type="button" className={`tcomp__foot-btn${showRepeat ? " is-on" : ""}`} onClick={() => setShowRepeat((x) => !x)}>
          ↻ Repeat
        </button>
      </div>
      {showRepeat ? (
        <div className="tcomp__list">
          {repeatOptions(due, todayIso).map((r) => (
            <button key={r.label} type="button" className="tcomp__row" onClick={() => onPick(r.due, true)}>
              <span className="tcomp__row-label">{r.label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function DeadlineMenu({ due, deadline, todayIso, onPick }: { due: string; deadline: string; todayIso: string; onPick: (iso: string) => void }) {
  return (
    <div className="tcomp__pop" role="dialog" aria-label="Deadline">
      <div className="tcomp__list">
        {deadlineShortcuts(due, todayIso).map((d) => (
          <button key={d.label} type="button" className={`tcomp__row${d.date === deadline ? " is-on" : ""}`} onClick={() => onPick(d.date)}>
            <span className="tcomp__ico tcomp__tone--deadline">
              <IconDeadline />
            </span>
            <span className="tcomp__row-label">{d.label}</span>
            <span className="tcomp__row-meta">{deadlineChip(d.date, todayIso)}</span>
          </button>
        ))}
      </div>
      <Calendar todayIso={todayIso} selected={deadline || null} start={dueDay(due) ?? undefined} onPick={onPick} />
    </div>
  );
}

function Calendar({ todayIso, selected, start, onPick }: { todayIso: string; selected: string | null; start?: string; onPick: (iso: string) => void }) {
  const [month, setMonth] = useState((selected ?? start ?? todayIso).slice(0, 7));
  const weeks = useMemo(() => monthGrid(month), [month]);
  return (
    <div className="tcomp__cal">
      <div className="tcomp__cal-head">
        <span className="tcomp__cal-month">{monthName(month)}</span>
        <button type="button" aria-label="Previous month" disabled={month <= todayIso.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, -1))}>
          ‹
        </button>
        <button type="button" aria-label="This month" onClick={() => setMonth(todayIso.slice(0, 7))}>
          ○
        </button>
        <button type="button" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>
          ›
        </button>
      </div>
      <div className="tcomp__cal-grid" role="grid">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <span key={i} className="tcomp__cal-dow">
            {d}
          </span>
        ))}
        {weeks.flat().map((d, i) =>
          d ? (
            <button
              key={d}
              type="button"
              className={`tcomp__cal-day${d === selected ? " is-on" : ""}${d === todayIso ? " is-today" : ""}`}
              disabled={d < todayIso}
              aria-label={d}
              aria-pressed={d === selected}
              onClick={() => onPick(d)}
            >
              {Number(d.slice(8))}
            </button>
          ) : (
            <span key={`x${i}`} />
          ),
        )}
      </div>
    </div>
  );
}

function LabelMenu({ all, chosen, fixed, onChange }: { all: string[]; chosen: string[]; fixed: string[]; onChange: (labels: string[]) => void }) {
  const [q, setQ] = useState("");
  const query = q.trim().replace(/^@/, "");
  const shown = all.filter((l) => !query || l.toLowerCase().includes(query.toLowerCase()));
  const flip = (l: string) => onChange(chosen.includes(l) ? chosen.filter((x) => x !== l) : [...chosen, l]);
  return (
    <div className="tcomp__pop tcomp__pop--narrow" role="dialog" aria-label="Labels">
      <input
        className="tcomp__type"
        placeholder="Type a label"
        value={q}
        autoFocus
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && query) {
            e.preventDefault();
            if (!chosen.includes(query)) onChange([...chosen, query]);
            setQ("");
          }
        }}
      />
      <div className="tcomp__list tcomp__list--scroll">
        {shown.map((l) => (
          <label key={l} className="tcomp__row">
            <input type="checkbox" checked={chosen.includes(l)} disabled={fixed.includes(l)} onChange={() => flip(l)} />
            <span className="tcomp__row-label">@{l}</span>
          </label>
        ))}
        {query && !all.some((l) => l.toLowerCase() === query.toLowerCase()) ? (
          <button type="button" className="tcomp__row" onClick={() => (onChange([...chosen, query]), setQ(""))}>
            <span className="tcomp__row-label">+ Add “@{query}”</span>
          </button>
        ) : null}
        {!shown.length && !query ? <p className="tcomp__hint">{all.length ? "No matches." : "Loading labels…"}</p> : null}
      </div>
    </div>
  );
}

function ProjectMenu({
  meta,
  needsProject,
  current,
  onPick,
}: {
  meta: TaskMeta;
  needsProject?: boolean;
  current: { projectId: string; sectionId: string };
  onPick: (to: { projectId: string; sectionId: string }) => void;
}) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const rows = useMemo(() => {
    const out: { key: string; label: string; color?: string; section: boolean; on: boolean; to: { projectId: string; sectionId: string } }[] = [];
    for (const p of meta.projects) {
      if (needsProject && p.inbox) continue;
      const secs = (meta.sections ?? []).filter((s) => s.projectId === p.id);
      const hit = !query || p.name.toLowerCase().includes(query);
      const secHits = secs.filter((s) => hit || s.name.toLowerCase().includes(query));
      if (!hit && !secHits.length) continue;
      out.push({ key: p.id, label: p.name, color: p.color, section: false, on: current.projectId === p.id && !current.sectionId, to: { projectId: p.id, sectionId: "" } });
      for (const s of secHits) out.push({ key: s.id, label: s.name, section: true, on: current.sectionId === s.id, to: { projectId: p.id, sectionId: s.id } });
    }
    return out;
  }, [meta, query, needsProject, current.projectId, current.sectionId]);
  return (
    <div className="tcomp__pop tcomp__pop--up" role="dialog" aria-label="Project">
      <input className="tcomp__type" placeholder="Type a project name" value={q} autoFocus onChange={(e) => setQ(e.target.value)} />
      <div className="tcomp__list tcomp__list--scroll">
        {rows.map((r) => (
          <button key={r.key} type="button" className={`tcomp__row${r.section ? " tcomp__row--section" : ""}${r.on ? " is-on" : ""}`} onClick={() => onPick(r.to)}>
            <span className="tcomp__ico">{r.section ? <IconSection /> : <span className="tcomp__hash" style={{ color: r.color }}>#</span>}</span>
            <span className="tcomp__row-label">{r.label}</span>
            {r.on ? <span className="tcomp__check">✓</span> : null}
          </button>
        ))}
        {!rows.length ? <p className="tcomp__hint">{meta.projects.length ? "No matches." : "Loading projects…"}</p> : null}
      </div>
    </div>
  );
}

/* ---------- icons ---------- */

const S = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const IconCalendar = () => (
  <svg {...S}><rect x="4" y="5" width="16" height="15" rx="2.5" /><path d="M4 9.5h16M9 3v4M15 3v4" /></svg>
);
const IconClock = () => (
  <svg {...S}><circle cx="12" cy="12" r="8" /><path d="M12 8v4l2.5 1.5" /></svg>
);
const IconTag = () => (
  <svg {...S}><path d="M4 12.5V5a1 1 0 0 1 1-1h7.5L20 11.5 12.5 19z" /><circle cx="8.5" cy="8.5" r="1.2" /></svg>
);
const IconInbox = () => (
  <svg {...S}><path d="M4 13l2.5-8h11L20 13v6H4z" /><path d="M4 13h4.5l1 2h5l1-2H20" /></svg>
);
