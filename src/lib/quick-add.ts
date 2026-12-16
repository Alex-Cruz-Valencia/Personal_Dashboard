/**
 * Quick Add (press Q): one line of text in Todoist's own quick-add syntax, e.g.
 * "Call dentist tomorrow 3pm p2 #Personal @phone". Todoist parses it for real
 * (`POST /api/tasks/quick` → Todoist's `/tasks/quick`); this file only previews, before Enter,
 * which chips the text will produce, and reads back what Todoist actually saved. Pure.
 *
 * The preview mirrors Todoist's tokens: `p1`–`p4`, `#Project`, `/Section`, `@label`, `{deadline}`
 * and the common date words. It shows the date phrase as typed rather than working out a day:
 * Todoist decides the day, and the toast after saving says what it chose.
 */

/** Longest line the route sends on. Todoist's own task name limit is 500. */
export const QUICK_ADD_MAX = 500;

export type QuickChipKind = "date" | "priority" | "project" | "section" | "label" | "deadline";

export interface QuickChip {
  kind: QuickChipKind;
  /** What the chip says: "Tomorrow 3pm", "P2", "Personal", "phone". */
  text: string;
  /** For dates: "today" / "tomorrow" pick Todoist's colors, the rest stay neutral. */
  tone?: "today" | "tomorrow" | "later" | "p1" | "p2" | "p3" | "deadline" | "label";
}

export interface QuickPreview {
  /** The task name left once the tokens are taken out. */
  title: string;
  chips: QuickChip[];
}

/** The route's check on the body's text: the first problem as a sentence, or null. */
export function quickAddProblem(text: unknown): string | null {
  if (typeof text !== "string" || !text.trim()) return "text is required";
  if (text.length > QUICK_ADD_MAX) return `text is too long (${QUICK_ADD_MAX} characters at most)`;
  if (/[\u0000-\u0008\u000b-\u001f]/.test(text)) return "text has control characters";
  return null;
}

/** Full weekday names stand alone; "sun" or "sat" alone is too often a word ("Sun cream"). */
const WEEKDAYS_FULL = "monday|tuesday|wednesday|thursday|friday|saturday|sunday";
const WEEKDAYS = "mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?";
const MONTHS =
  "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const TIME = "(?:at\\s+)?(?:\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)|\\d{1,2}:\\d{2}|noon|midnight)";
const DAY_WORD =
  `today|tonight|tomorrow|yesterday|next\\s+week|next\\s+month|next\\s+year|this\\s+weekend|next\\s+weekend|weekend` +
  `|(?:next|this|on)\\s+(?:${WEEKDAYS})|${WEEKDAYS_FULL}` +
  `|in\\s+\\d+\\s+(?:days?|weeks?|months?|years?)` +
  `|(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?` +
  `|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})(?:\\s+\\d{4})?` +
  `|\\d{4}-\\d{2}-\\d{2}`;
/** "every monday", "every day at 9am", "every 2 weeks", "every weekday". */
const EVERY = `every\\s+(?:other\\s+)?(?:\\d+\\s+)?(?:day|days|week|weeks|month|months|year|years|weekday|workday|morning|evening|${WEEKDAYS})(?:\\s*,\\s*(?:${WEEKDAYS}))*`;

/** One date phrase, with an optional time before or after the day. Whole words only. */
const DATE_RE = new RegExp(
  `(?<![\\w#@/])(?:(?:${EVERY}|${DAY_WORD})(?:\\s+${TIME})?|${TIME}(?:\\s+(?:${DAY_WORD}))?)(?![\\w])`,
  "i",
);

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Takes the longest known name that follows `sigil` at `rest`'s start (names may have spaces, as
 * in Todoist), else the single word there. Returns the name and how many characters it used.
 */
function nameAt(rest: string, names: readonly string[]): { name: string; used: number } | null {
  const lower = rest.toLowerCase();
  let best = "";
  for (const n of names) {
    const ln = n.toLowerCase();
    if (ln.length > best.length && lower.startsWith(ln) && !/[\w-]/.test(rest.charAt(ln.length))) best = rest.slice(0, n.length);
  }
  if (best) return { name: best, used: best.length };
  const word = /^[^\s#@{}]+/.exec(rest)?.[0];
  return word ? { name: word, used: word.length } : null;
}

/**
 * What Todoist will make of `text`. `projects` and `sections` are the account's names when they've
 * loaded, so "#Side Projects" is one chip; without them a name ends at the first space.
 */
export function previewQuickAdd(
  text: string,
  known: { projects?: readonly string[]; sections?: readonly string[] } = {},
): QuickPreview {
  const chips: QuickChip[] = [];
  let rest = text;

  // {deadline} first: braces may hold date words that would otherwise read as the due date.
  rest = rest.replace(/\{([^{}]{1,60})\}/g, (_, inner: string) => {
    const t = squash(inner);
    if (t) chips.push({ kind: "deadline", text: capitalize(t), tone: "deadline" });
    return " ";
  });

  // #Project, /Section, @label: a sigil at the start or after a space.
  let out = "";
  for (let i = 0; i < rest.length; i++) {
    const c = rest[i];
    const atStart = i === 0 || /\s/.test(rest[i - 1]);
    if (atStart && (c === "#" || c === "@" || c === "/")) {
      const names = c === "#" ? known.projects ?? [] : c === "/" ? known.sections ?? [] : [];
      const hit = nameAt(rest.slice(i + 1), names);
      if (hit) {
        const kind: QuickChipKind = c === "#" ? "project" : c === "/" ? "section" : "label";
        if (!chips.some((x) => x.kind === kind && kind !== "label")) {
          chips.push({ kind, text: hit.name, tone: kind === "label" ? "label" : undefined });
        } else if (kind !== "label") {
          // Todoist keeps the last project or section; so does the preview.
          const at = chips.findIndex((x) => x.kind === kind);
          chips[at] = { kind, text: hit.name };
        }
        i += hit.used;
        out += " ";
        continue;
      }
    }
    out += c;
  }
  rest = out;

  // p1–p4: the last one wins, as in Todoist. P4 is "no priority", so no chip.
  const found: number[] = [];
  rest = rest.replace(/(?<![\w#@/])p([1-4])(?!\w)/gi, (_, n: string) => {
    found.push(Number(n));
    return " ";
  });
  const priority = found.at(-1);
  if (priority !== undefined && priority < 4) chips.push({ kind: "priority", text: `P${priority}`, tone: `p${priority}` as QuickChip["tone"] });

  // The first date phrase. Todoist reads one due date per task.
  const m = DATE_RE.exec(rest);
  if (m) {
    const phrase = squash(m[0]);
    const lower = phrase.toLowerCase();
    const tone = /\btomorrow\b/.test(lower)
      ? "tomorrow"
      : /\b(today|tonight)\b/.test(lower) || /^(at\s+)?([\d:]+\s*(am|pm)?|noon|midnight)$/.test(lower)
        ? "today"
        : "later";
    chips.unshift({ kind: "date", text: capitalize(phrase.replace(/^at\s+/i, "")), tone });
    rest = rest.slice(0, m.index) + " " + rest.slice(m.index + m[0].length);
  }

  return { title: squash(rest), chips };
}

/** The parts of Todoist's answer the toast reads. */
interface SavedTask {
  id?: unknown;
  content?: unknown;
  priority?: unknown;
  due?: { string?: unknown; date?: unknown } | null;
}

/**
 * What Todoist actually saved, for the toast: `Added "Call dentist" · Tomorrow 3pm · P2`. Reads
 * Todoist's own answer (its priority runs 4 = P1 … 1 = P4), so a word the preview guessed wrong
 * shows up here as it really is.
 */
export function savedSummary(task: SavedTask): { id: string | null; text: string } {
  const id = typeof task.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(task.id) ? task.id : null;
  const name = typeof task.content === "string" && task.content.trim() ? task.content.trim() : "Task";
  const short = name.length > 40 ? `${name.slice(0, 39)}…` : name;
  const parts = [`Added “${short}”`];
  const due = task.due && typeof task.due.string === "string" ? task.due.string.trim() : "";
  if (due) parts.push(capitalize(due));
  else if (task.due && typeof task.due.date === "string") parts.push(task.due.date.slice(0, 10));
  if (typeof task.priority === "number" && task.priority >= 2 && task.priority <= 4) parts.push(`P${5 - task.priority}`);
  return { id, text: parts.join(" · ") };
}

/** True when a key press should open Quick Add: a plain Q, outside any field or open dialog. */
export function opensQuickAdd(e: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  repeat?: boolean;
  typing: boolean;
  dialogOpen: boolean;
}): boolean {
  if (e.key !== "q" && e.key !== "Q") return false;
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return false;
  return !e.typing && !e.dialogOpen;
}
