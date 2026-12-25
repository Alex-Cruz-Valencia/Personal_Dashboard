"use client";

import { useState, useSyncExternalStore } from "react";
import { addWaiting, isWaitingList, phaseHint, phaseLabel, readyForDeeper, ROUNDS, tallyLine, type WaitingItem } from "@/lib/focus-cycle";
import { formatClock, useFocus } from "./Focus";

/**
 * The focus cycle in the calendar's header (DESIGN_LOG "Focus cycle"): the phase, its countdown
 * and the block's place in the round, with the controls that phase needs. The AI check-in opens a
 * small card here: the line you parked at the end of focus, a "waiting on" list you keep yourself,
 * and the day's tally. All of it stays in this browser.
 */

const WAITING_KEY = "dashboard_focus_waiting";
let waiting: WaitingItem[] | null = null;
const listeners = new Set<() => void>();
const EMPTY: WaitingItem[] = [];

function readWaiting(): WaitingItem[] {
  if (waiting) return waiting;
  try {
    const v = JSON.parse(window.localStorage.getItem(WAITING_KEY) ?? "[]") as unknown;
    waiting = isWaitingList(v) ? v : [];
  } catch {
    waiting = [];
  }
  return waiting;
}

function setWaiting(next: WaitingItem[]) {
  waiting = next;
  try {
    window.localStorage.setItem(WAITING_KEY, JSON.stringify(next));
  } catch {
    /* private mode: kept for this page view */
  }
  listeners.forEach((l) => l());
}

function useWaiting(): WaitingItem[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    readWaiting,
    () => EMPTY,
  );
}

export function CycleStatus() {
  const focus = useFocus();
  const c = focus.cycle;
  if (!c) return null;
  const clock = c.phase === "ready" ? "" : formatClock(focus.cycleRemainingMs);
  return (
    <div className={`vcal__status cycle cycle--${c.phase}`} role="timer" aria-live="off">
      <div className="cycle__row">
        <span className="vcal__tag cycle__tag">{phaseLabel(c)}</span>
        {c.phase === "focus" && c.name !== "Focus" ? <span className="vcal__name">{c.name}</span> : null}
        {clock ? <span className="vcal__when">{clock}</span> : null}
        <span className="cycle__dots" aria-label={`Block ${c.round} of ${ROUNDS}`}>
          {Array.from({ length: ROUNDS }, (_, i) => (
            <i key={i} className={i < c.round - (c.phase === "focus" ? 1 : 0) ? "is-done" : i === c.round - 1 ? "is-now" : ""} />
          ))}
        </span>
        <span className="cycle__actions">
          {c.phase === "focus" && !c.extended ? (
            <button type="button" className="vcal__btn" onClick={focus.cycleExtend} title="Ten more minutes, once per block">
              +10
            </button>
          ) : null}
          {c.phase === "focus" ? (
            <button type="button" className="vcal__btn" onClick={focus.cycleCheckNow} title="End focus early and check on AI now. Counted in the tally.">
              Check now
            </button>
          ) : null}
          {c.phase === "checkin" ? (
            <button type="button" className="vcal__btn vcal__btn--primary" onClick={focus.cycleFinishCheckIn}>
              Done, take a break
            </button>
          ) : null}
          {c.phase === "break" || c.phase === "ready" ? (
            <button type="button" className={`vcal__btn${c.phase === "ready" ? " vcal__btn--primary" : ""}`} onClick={focus.cycleNext}>
              Start focus
            </button>
          ) : null}
          <button type="button" className="vcal__btn" onClick={focus.stopCycle} title="End the cycle">
            Stop
          </button>
        </span>
      </div>
      <p className="cycle__hint">{phaseHint(c)}</p>
      {c.phase === "focus" && c.park ? <p className="cycle__park">Last stop: {c.park}</p> : null}
      {c.phase === "checkin" ? <CheckIn /> : null}
    </div>
  );
}

function CheckIn() {
  const focus = useFocus();
  const list = useWaiting();
  // Fresh for each check-in; a reload mid-check-in keeps what was written in this one.
  const c = focus.cycle;
  const [park, setPark] = useState(c && c.parkFor === c.startedAt ? (c.park ?? "") : "");
  const [draft, setDraft] = useState("");
  const add = () => {
    setWaiting(addWaiting(list, draft, `w${Date.now().toString(36)}`));
    setDraft("");
  };
  return (
    <div className="cycle__checkin">
      <label className="cycle__label" htmlFor="cycle-park">
        Where did you stop?
      </label>
      <input
        id="cycle-park"
        className="taskedit__text"
        value={park}
        maxLength={200}
        placeholder="One line, so the next block starts fast"
        onChange={(e) => setPark(e.target.value)}
        onBlur={() => focus.setPark(park.trim())}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
      />
      <p className="cycle__label">Waiting on</p>
      {list.length ? (
        <ul className="cycle__waiting">
          {list.map((w) => (
            <li key={w.id}>
              <span>{w.text}</span>
              <button type="button" className="cycle__x" aria-label={`Remove “${w.text}”`} onClick={() => setWaiting(list.filter((x) => x.id !== w.id))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cycle__empty">Nothing yet. Add the agents and runs you&apos;re waiting on.</p>
      )}
      <form
        className="cycle__add"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input className="taskedit__text" value={draft} maxLength={120} placeholder="e.g. Claude: migrate the tests" aria-label="Add something you're waiting on" onChange={(e) => setDraft(e.target.value)} />
        <button type="submit" className="vcal__btn" disabled={!draft.trim()}>
          Add
        </button>
      </form>
      <p className="cycle__tally">{tallyLine(focus.tally[focus.todayIso])}</p>
      {c && readyForDeeper(focus.tally, focus.todayIso, c.preset) ? (
        <p className="cycle__tally cycle__deeper">Your focus held most of this week. Ready for longer blocks? Try 45 / 5 / 10 under ⚙ Focus cycle.</p>
      ) : null}
    </div>
  );
}
