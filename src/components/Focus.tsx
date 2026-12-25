"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { FOCUS_CYCLE_EVENT } from "@/lib/command-menu";
import { askResume } from "@/lib/resume-prompt";
import {
  bump,
  checkNow,
  currentLengthMs,
  cycleTitle,
  extend,
  finishCheckIn,
  isCycle,
  nextFocus,
  remainingMs as cycleLeft,
  settle,
  startCycle as newCycle,
  tallyFor,
  type Cycle,
  type CyclePhase,
  type CyclePreset,
  type Tally,
} from "@/lib/focus-cycle";

/** Local only: a focus session is remembered in this browser and writes nothing anywhere. */
const KEY = "dashboard_focus";
/** The focus cycle (focus → AI check-in → break), also local; see lib/focus-cycle.ts. */
const CYCLE_KEY = "dashboard_focus_cycle";
const TALLY_KEY = "dashboard_focus_tally";
/** A session that ended this long ago is from another day; don't bring it back. */
const STALE_MS = 6 * 60 * 60 * 1000;

/** Opens Ambient for the break; `AmbientClock` listens. */
export const AMBIENT_EVENT = "dashboard:ambient";

interface Session {
  name: string;
  durationMs: number;
  /** Decimal hour on the arc when it started, so the block can be drawn. */
  startHour: number;
  /** Epoch ms when it ends; null while paused. */
  endsAt: number | null;
  /** Time left, frozen while paused. */
  remainingMs: number;
  /** The Todoist task it's for, so stopping can ask where you left it. */
  taskId?: string;
}

/** `park` is the line written at the last check-in; `parkFor` the check-in it belongs to (its start). */
type StoredCycle = Cycle & { park?: string; parkFor?: number };

export interface FocusApi {
  /** A plain focus session, or the cycle's focus block (so the calendar draws either). */
  session: Session | null;
  remainingMs: number;
  done: boolean;
  start: (name: string, minutes: number, taskId?: string) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  /** The focus cycle, when one is running (its name hidden in privacy mode). */
  cycle: StoredCycle | null;
  /** Time left in the cycle's current phase. */
  cycleRemainingMs: number;
  /** The daily tally of focus blocks, early checks and overruns. */
  tally: Tally;
  todayIso: string;
  startCycle: (name?: string, taskId?: string) => void;
  cycleCheckNow: () => void;
  cycleExtend: () => void;
  cycleFinishCheckIn: () => void;
  cycleNext: () => void;
  stopCycle: () => void;
  /** The one line written when focus ends: where you stopped. */
  setPark: (text: string) => void;
}

const Ctx = createContext<FocusApi | null>(null);

export function useFocus(): FocusApi {
  const api = useContext(Ctx);
  if (!api) throw new Error("useFocus must be used within FocusProvider");
  return api;
}

/** For places that may render outside the provider (Ambient). */
export function useFocusMaybe(): FocusApi | null {
  return useContext(Ctx);
}

export function formatClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: the timer still works for this page view */
  }
}

function load(): Session | null {
  const s = read<Session>(KEY);
  if (!s || typeof s.name !== "string" || typeof s.durationMs !== "number") return null;
  // Otherwise yesterday's finished session sits in the tab title and on today's calendar.
  if (s.endsAt != null && Date.now() - s.endsAt > STALE_MS) {
    write(KEY, null);
    return null;
  }
  return s;
}

function loadCycle(): StoredCycle | null {
  const c = read<unknown>(CYCLE_KEY);
  if (!isCycle(c)) return null;
  // A cycle left waiting since another day isn't brought back.
  if (Date.now() - c.endsAt > STALE_MS) {
    write(CYCLE_KEY, null);
    return null;
  }
  return c as StoredCycle;
}

// ── Chime and notification at each phase change ──────────────────────────────────────────────

let audio: AudioContext | null = null;
/** Made on the click that starts a cycle, since browsers only allow sound after a gesture. */
function primeAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!audio && AC) audio = new AC();
    void audio?.resume();
  } catch {
    audio = null;
  }
}

/** Two soft notes: rising into focus or back from a break, falling out of focus. Quiet on purpose. */
function chime(to: CyclePhase) {
  const ctx = audio;
  if (!ctx) return;
  const notes = to === "focus" || to === "ready" ? [523.25, 659.25] : [659.25, 523.25];
  const t0 = ctx.currentTime;
  notes.forEach((f, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = f;
    const t = t0 + i * 0.22;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.65);
  });
}

const NOTICE: Record<CyclePhase, string> = {
  focus: "Focus",
  checkin: "Time for your AI check-in (5 min)",
  break: "Break: step away from the screen",
  ready: "Break's over. Start the next focus block when you're back.",
};

/** Only when the tab is hidden, and only with permission already granted. */
function notify(to: CyclePhase) {
  if (document.visibilityState === "visible" || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const n = new Notification(NOTICE[to], { tag: "dashboard-focus-cycle" });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    /* some browsers only allow notifications from a service worker */
  }
}

export function FocusProvider({
  nowHour,
  hideName = false,
  preset = "30",
  todayIso = "",
  children,
}: {
  nowHour: number;
  hideName?: boolean;
  preset?: CyclePreset;
  todayIso?: string;
  children: ReactNode;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [cycle, setCycle] = useState<StoredCycle | null>(null);
  const [tally, setTally] = useState<Tally>({});
  const [now, setNow] = useState(() => Date.now());
  const nowHourRef = useRef(nowHour);
  const cycleRef = useRef<StoredCycle | null>(null);
  const tallyRef = useRef<Tally>({});
  const isoRef = useRef(todayIso);
  useEffect(() => {
    nowHourRef.current = nowHour;
    isoRef.current = todayIso;
  }, [nowHour, todayIso]);

  const updateCycle = useCallback((next: StoredCycle | null) => {
    cycleRef.current = next;
    setCycle(next);
    write(CYCLE_KEY, next);
  }, []);

  const count = useCallback((add: Parameters<typeof bump>[2]) => {
    if (!isoRef.current) return;
    const next = bump(tallyRef.current, isoRef.current, add);
    tallyRef.current = next;
    setTally(next);
    write(TALLY_KEY, next);
  }, []);

  // Restore after hydration (localStorage doesn't exist on the server). A cycle left running while
  // the tab was closed catches up to the phase it's in now, quietly.
  useEffect(() => {
    tallyRef.current = read<Tally>(TALLY_KEY) ?? {};
    setTally(tallyRef.current);
    setSession(load());
    const c = loadCycle();
    if (c) {
      const { cycle: caught, passed } = settle(c, Date.now());
      if (passed.length) count(tallyFor(passed));
      updateCycle(caught);
    }
  }, [count, updateCycle]);

  const running = session?.endsAt != null;
  const remainingMs = session ? (session.endsAt != null ? session.endsAt - now : session.remainingMs) : 0;
  const done = session != null && session.endsAt != null && remainingMs <= 0;
  const cycleTicking = cycle != null && cycle.phase !== "ready";

  // Tick once a second while something is counting down. The cycle moves on here, so the chime,
  // notification and Ambient fire once per change, not on every render.
  useEffect(() => {
    if ((!running || done) && !cycleTicking) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      const c = cycleRef.current;
      if (!c) return;
      const { cycle: next, passed } = settle(c, t);
      if (!passed.length) return;
      count(tallyFor(passed));
      updateCycle(next);
      chime(next.phase);
      notify(next.phase);
      if (next.phase === "break" && document.visibilityState === "visible") window.dispatchEvent(new Event(AMBIENT_EVENT));
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, done, cycleTicking, count, updateCycle]);

  const startCycle = useCallback(
    (name = "Focus", taskId?: string) => {
      primeAudio();
      if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission().catch(() => {});
      const t = Date.now();
      setNow(t);
      setSession(null);
      write(KEY, null);
      updateCycle(newCycle(preset, t, nowHourRef.current, name, taskId));
    },
    [preset, updateCycle],
  );

  // ⌘K starts one without a task.
  useEffect(() => {
    const on = () => {
      if (!cycleRef.current) startCycle();
    };
    window.addEventListener(FOCUS_CYCLE_EVENT, on);
    return () => window.removeEventListener(FOCUS_CYCLE_EVENT, on);
  }, [startCycle]);

  // Privacy mode: the session runs on, but its task's name never shows (calendar block, tab title).
  const shownCycle = useMemo(() => (cycle && hideName ? { ...cycle, name: "Focus" } : cycle), [cycle, hideName]);
  const cycleRemainingMs = cycle ? cycleLeft(cycle, now) : 0;
  // The cycle's focus block stands in for a session, so the calendar draws it the same way.
  const cycleSession = useMemo<Session | null>(
    () =>
      shownCycle && shownCycle.phase === "focus"
        ? { name: shownCycle.name, durationMs: currentLengthMs(shownCycle), startHour: shownCycle.startHour, endsAt: shownCycle.endsAt, remainingMs: cycleRemainingMs }
        : null,
    [shownCycle, cycleRemainingMs],
  );
  const shown = useMemo(() => (session && hideName ? { ...session, name: "Focus" } : session), [session, hideName]);

  // The countdown in the tab title, so it shows from another window.
  const title = shownCycle
    ? cycleTitle(shownCycle, formatClock(cycleRemainingMs))
    : shown
      ? done
        ? `Focus complete · ${shown.name}`
        : `${formatClock(remainingMs)} · ${shown.name}`
      : null;
  useEffect(() => {
    if (!title) return;
    let original = document.title;
    document.title = title;
    // Next writes the page's metadata title back after hydration and refreshes, and nothing ticks
    // while a cycle waits for "Start focus": keep ours, and remember theirs for when we leave.
    const watch = new MutationObserver(() => {
      if (document.title === title) return;
      original = document.title;
      document.title = title;
    });
    watch.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      watch.disconnect();
      document.title = original;
    };
  }, [title]);

  const update = useCallback((next: Session | null) => {
    setSession(next);
    write(KEY, next);
  }, []);

  const api = useMemo<FocusApi>(
    () => ({
      session: shown ?? cycleSession,
      remainingMs: shown ? remainingMs : cycleRemainingMs,
      done: shown ? done : false,
      start: (name, minutes, taskId) => {
        const durationMs = minutes * 60_000;
        setNow(Date.now());
        update({ name, durationMs, startHour: nowHourRef.current, endsAt: Date.now() + durationMs, remainingMs: durationMs, ...(taskId ? { taskId } : {}) });
      },
      pause: () => {
        if (session && session.endsAt != null) update({ ...session, endsAt: null, remainingMs: Math.max(0, session.endsAt - Date.now()) });
      },
      resume: () => {
        setNow(Date.now());
        if (session && session.endsAt == null) update({ ...session, endsAt: Date.now() + session.remainingMs });
      },
      // Leaving a task's session (stopped early or finished): offer the one-line "where I left off".
      stop: () => {
        if (session?.taskId && !hideName) askResume({ id: session.taskId, name: session.name });
        update(null);
      },
      cycle: shownCycle,
      cycleRemainingMs,
      tally,
      todayIso,
      startCycle,
      cycleCheckNow: () => {
        const c = cycleRef.current;
        if (c?.phase !== "focus") return;
        const t = Date.now();
        setNow(t);
        count({ focus: 1, early: 1 });
        updateCycle(checkNow(c, t));
        chime("checkin");
      },
      cycleExtend: () => {
        const c = cycleRef.current;
        if (c) updateCycle(extend(c));
      },
      cycleFinishCheckIn: () => {
        const c = cycleRef.current;
        if (c?.phase !== "checkin") return;
        const t = Date.now();
        setNow(t);
        updateCycle(finishCheckIn(c, t));
        window.dispatchEvent(new Event(AMBIENT_EVENT));
      },
      cycleNext: () => {
        const c = cycleRef.current;
        if (!c) return;
        primeAudio();
        const t = Date.now();
        setNow(t);
        updateCycle(nextFocus(c, t, nowHourRef.current));
        chime("focus");
      },
      stopCycle: () => {
        const c = cycleRef.current;
        if (c?.taskId && !hideName) askResume({ id: c.taskId, name: c.name });
        updateCycle(null);
      },
      setPark: (text) => {
        const c = cycleRef.current;
        if (c) updateCycle({ ...c, park: text.slice(0, 200), parkFor: c.startedAt });
      },
    }),
    [session, shown, cycleSession, remainingMs, done, update, hideName, shownCycle, cycleRemainingMs, tally, todayIso, startCycle, count, updateCycle],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
