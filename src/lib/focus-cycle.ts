/**
 * The focus cycle: focus, a short AI check-in, a break, three times, then a long break. Pure state
 * transitions over epoch-ms timestamps, so a reload (or a tab left closed) lands in the right
 * phase; `Focus.tsx` keeps the state in localStorage and draws it. Local to this browser, and it
 * writes nothing to the calendar or Todoist (DESIGN_LOG "Focus cycle").
 *
 * Phases: focus → checkin → break → ready. "ready" waits for a click, so the next focus never runs
 * while you're away from the desk.
 */

export type CyclePreset = "30" | "45" | "20";
export const CYCLE_PRESETS: readonly CyclePreset[] = ["30", "45", "20"];

/** Minutes per phase. 30/5/5 is the default; 45/5/10 is for deeper focus; 20/5/5 for low-energy days. */
export const PRESET_MINUTES: Record<CyclePreset, { focus: number; check: number; rest: number }> = {
  "30": { focus: 30, check: 5, rest: 5 },
  "45": { focus: 45, check: 5, rest: 10 },
  "20": { focus: 20, check: 5, rest: 5 },
};

/** Focus blocks per round; the break after the last one is the long one. */
export const ROUNDS = 3;
export const LONG_BREAK_MIN = 20;
/** "+10" adds this once per focus block, for when you're in flow. */
export const EXTEND_MIN = 10;

export type CyclePhase = "focus" | "checkin" | "break" | "ready";

export interface Cycle {
  preset: CyclePreset;
  /** 1..ROUNDS: which focus block of the round this is (or was, during its check-in and break). */
  round: number;
  phase: CyclePhase;
  /** Epoch ms the current phase started. */
  startedAt: number;
  /** Epoch ms it ends; for "ready", the moment the break ended. */
  endsAt: number;
  /** Whether this focus block has used its one "+10". */
  extended: boolean;
  /** Ended early with "Check now". */
  early: boolean;
  /** Decimal hour (viewer's day) the focus block started, so the calendar can draw it. */
  startHour: number;
  /** The task it's for, if started from one. */
  name: string;
  taskId?: string;
}

const MIN = 60_000;

export function phaseMs(c: Pick<Cycle, "preset" | "round" | "phase">): number {
  const m = PRESET_MINUTES[c.preset];
  if (c.phase === "focus") return m.focus * MIN;
  if (c.phase === "checkin") return m.check * MIN;
  if (c.phase === "break") return (c.round >= ROUNDS ? LONG_BREAK_MIN : m.rest) * MIN;
  return 0;
}

export function startCycle(preset: CyclePreset, now: number, startHour: number, name = "Focus", taskId?: string): Cycle {
  const c: Cycle = { preset, round: 1, phase: "focus", startedAt: now, endsAt: 0, extended: false, early: false, startHour, name, ...(taskId ? { taskId } : {}) };
  return { ...c, endsAt: now + phaseMs(c) };
}

function enter(c: Cycle, phase: CyclePhase, at: number): Cycle {
  const next = { ...c, phase, startedAt: at };
  return { ...next, endsAt: phase === "ready" ? at : at + phaseMs(next) };
}

/**
 * Moves past every phase that has run out by `now`, stopping at "ready". `passed` lists the phases
 * that ran to their end on their own (for the chime and the tally), oldest first.
 */
export function settle(c: Cycle, now: number): { cycle: Cycle; passed: CyclePhase[] } {
  const passed: CyclePhase[] = [];
  let cur = c;
  while (cur.phase !== "ready" && now >= cur.endsAt) {
    passed.push(cur.phase);
    const at = cur.endsAt;
    cur = cur.phase === "focus" ? enter({ ...cur, early: false }, "checkin", at) : cur.phase === "checkin" ? enter(cur, "break", at) : enter(cur, "ready", at);
  }
  return { cycle: cur, passed };
}

/** "Check now": end focus early and go to the check-in. Counted in the tally as an early check. */
export function checkNow(c: Cycle, now: number): Cycle {
  return c.phase === "focus" ? enter({ ...c, early: true }, "checkin", now) : c;
}

/** Done with the check-in: on to the break. */
export function finishCheckIn(c: Cycle, now: number): Cycle {
  return c.phase === "checkin" ? enter(c, "break", now) : c;
}

/** Start the next focus block (from the break or after it). After the long break, a new round. */
export function nextFocus(c: Cycle, now: number, startHour: number): Cycle {
  if (c.phase !== "break" && c.phase !== "ready") return c;
  const round = c.round >= ROUNDS ? 1 : c.round + 1;
  return enter({ ...c, round, extended: false, early: false, startHour }, "focus", now);
}

/** "+10", once per focus block. */
export function extend(c: Cycle): Cycle {
  if (c.phase !== "focus" || c.extended) return c;
  return { ...c, extended: true, endsAt: c.endsAt + EXTEND_MIN * MIN };
}

export function remainingMs(c: Cycle, now: number): number {
  return c.phase === "ready" ? 0 : Math.max(0, c.endsAt - now);
}

/** Length of the current phase as it stands (a "+10" included). */
export function currentLengthMs(c: Cycle): number {
  return Math.max(0, c.endsAt - c.startedAt);
}

export function phaseLabel(c: Cycle): string {
  if (c.phase === "focus") return "Focus";
  if (c.phase === "checkin") return "AI check-in";
  if (c.phase === "break") return c.round >= ROUNDS ? "Long break" : "Break";
  return "Break's over";
}

/** The tab title: the phase and its countdown, so it reads from another window. */
export function cycleTitle(c: Cycle, clock: string): string {
  if (c.phase === "ready") return "Break's over · start focus";
  if (c.phase === "focus") return c.name === "Focus" ? `Focus ${clock}` : `${clock} · ${c.name}`;
  return `${phaseLabel(c)} ${clock}`;
}

/** One line under the phase: what this phase is for. */
export function phaseHint(c: Cycle): string {
  if (c.phase === "focus") return `Block ${c.round} of ${ROUNDS}. Agents can wait for the check-in.`;
  if (c.phase === "checkin") return "Unblock what needs you, start the next task, leave the rest for next time.";
  if (c.phase === "break") return "Off screen: stand up, look away, move.";
  return `Block ${c.round >= ROUNDS ? 1 : c.round + 1} of ${ROUNDS} starts when you're back.`;
}

export function isCycle(v: unknown): v is Cycle {
  if (!v || typeof v !== "object") return false;
  const c = v as Record<string, unknown>;
  return (
    CYCLE_PRESETS.includes(c.preset as CyclePreset) &&
    ["focus", "checkin", "break", "ready"].includes(c.phase as string) &&
    typeof c.round === "number" && c.round >= 1 && c.round <= ROUNDS &&
    typeof c.startedAt === "number" && typeof c.endsAt === "number" &&
    typeof c.name === "string" && typeof c.startHour === "number"
  );
}

// ── The daily tally: enough to judge a week of cycles ─────────────────────────────────────────

export interface TallyDay {
  /** Focus blocks finished (on time or with "Check now"). */
  focus: number;
  /** Of those, ended early with "Check now". */
  early: number;
  /** Check-ins that ran into their hard stop. */
  overrun: number;
}
export type Tally = Record<string, TallyDay>;
/** Days kept, newest first. */
export const TALLY_DAYS = 14;

export function bump(tally: Tally, iso: string, what: Partial<TallyDay>): Tally {
  const day = tally[iso] ?? { focus: 0, early: 0, overrun: 0 };
  const next: Tally = {
    ...tally,
    [iso]: { focus: day.focus + (what.focus ?? 0), early: day.early + (what.early ?? 0), overrun: day.overrun + (what.overrun ?? 0) },
  };
  const keep = Object.keys(next).sort().reverse().slice(0, TALLY_DAYS);
  return Object.fromEntries(keep.map((k) => [k, next[k]]));
}

/** What the passed phases add to the tally. */
export function tallyFor(passed: CyclePhase[]): Partial<TallyDay> {
  return { focus: passed.filter((p) => p === "focus").length, overrun: passed.filter((p) => p === "checkin").length };
}

export function tallyLine(day: TallyDay | undefined): string {
  if (!day || day.focus === 0) return "No focus blocks yet today.";
  const parts = [`${day.focus} focus block${day.focus === 1 ? "" : "s"}`];
  if (day.early) parts.push(`${day.early} checked early`);
  if (day.overrun) parts.push(`${day.overrun} check-in${day.overrun === 1 ? "" : "s"} ran over`);
  return `Today: ${parts.join(" · ")}`;
}

/**
 * Whether the last seven days suggest moving from 30/5/5 to 45/5/10: at least 12 focus blocks,
 * few of them cut short with "Check now" (under 1 in 5) and check-ins mostly ending on time
 * (under 1 in 5 hitting the hard stop). Only asked while on 30/5/5.
 */
export function readyForDeeper(tally: Tally, todayIso: string, preset: CyclePreset): boolean {
  if (preset !== "30" || !todayIso) return false;
  const from = new Date(`${todayIso}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 6);
  const since = from.toISOString().slice(0, 10);
  const days = Object.entries(tally).filter(([iso]) => iso >= since && iso <= todayIso).map(([, d]) => d);
  const focus = days.reduce((n, d) => n + d.focus, 0);
  const early = days.reduce((n, d) => n + d.early, 0);
  const overrun = days.reduce((n, d) => n + d.overrun, 0);
  return focus >= 12 && early / focus < 0.2 && overrun / focus < 0.2;
}

// ── "Waiting on": what the check-in looks at ───────────────────────────────────────────────

export interface WaitingItem {
  id: string;
  text: string;
}
export const WAITING_MAX = 12;
export const WAITING_TEXT_MAX = 120;

export function addWaiting(list: WaitingItem[], text: string, id: string): WaitingItem[] {
  const t = text.replace(/\s+/g, " ").trim().slice(0, WAITING_TEXT_MAX);
  if (!t) return list;
  return [...list, { id, text: t }].slice(-WAITING_MAX);
}

export function isWaitingList(v: unknown): v is WaitingItem[] {
  return Array.isArray(v) && v.every((i) => i && typeof i.id === "string" && typeof i.text === "string");
}
