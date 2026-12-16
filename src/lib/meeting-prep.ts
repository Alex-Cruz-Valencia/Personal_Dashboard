/**
 * Meeting prep without AI: what the event card's "Prep" section looks up when it opens. Plain
 * searches only: recent mail with the guests (subject and date), and open tasks that mention the
 * event or a guest. Pure helpers, shared by the route and the card. No model call.
 */

/** At most this many guests go into a search; a big meeting would make a useless query. */
export const PREP_MAX_GUESTS = 10;
/** Threads shown. */
export const PREP_THREADS = 3;
/** Tasks shown. */
export const PREP_TASKS = 5;
/** How far back the mail search looks. */
export const PREP_DAYS = 90;

export interface PrepGuestInput {
  email?: string;
  name?: string;
  self?: boolean;
}

/** One recent thread with a guest: subject and when only. */
export interface PrepThread {
  id: string;
  subject: string;
  /** Epoch ms of its newest message. */
  at: number;
  /** Opens the thread in Gmail. */
  url: string;
}

/** An open task that mentions the event or a guest. */
export interface PrepTask {
  id: string;
  name: string;
  /** The word it matched, e.g. "Priya" or the event's title. */
  matched: string;
  url: string;
}

/** What `POST /api/events/prep` answers. A part that couldn't be read is null, not empty. */
export interface PrepResult {
  searchUrl: string;
  threads: PrepThread[] | null;
  tasks: PrepTask[] | null;
}

const EMAIL = /^[^\s@<>(){}"',;:]+@[^\s@<>(){}"',;:]+\.[^\s@<>(){}"',;:]+$/;

/**
 * The guests worth searching for: real addresses (no rooms or resources, not you), lowercased,
 * each once, at most PREP_MAX_GUESTS; and their names, when Google has a name and not just the address.
 */
export function prepGuests(guests: PrepGuestInput[]): { emails: string[]; names: string[] } {
  const emails: string[] = [];
  const names: string[] = [];
  for (const g of guests) {
    if (g.self) continue;
    const email = g.email?.trim().toLowerCase();
    if (!email || !EMAIL.test(email) || email.endsWith("resource.calendar.google.com")) continue;
    if (emails.includes(email) || emails.length >= PREP_MAX_GUESTS) continue;
    emails.push(email);
    const name = g.name?.trim();
    if (name && !name.includes("@") && name.toLowerCase() !== email) names.push(name.slice(0, 60));
  }
  return { emails, names };
}

/** Gmail's search for mail from or to any of them, recent only. `{…}` is Gmail's OR. */
export function gmailGuestQuery(emails: string[], days = PREP_DAYS): string {
  const parts = emails.flatMap((e) => [`from:${e}`, `to:${e}`]);
  return `{${parts.join(" ")}} newer_than:${days}d -in:chats`;
}

/** The same search, opened in Gmail. `account` is the address (or index) Gmail links use. */
export function gmailSearchUrl(query: string, account?: string): string {
  return `https://mail.google.com/mail/u/${account ? encodeURIComponent(account) : "0"}/#search/${encodeURIComponent(query)}`;
}

/** Words too general to find anything: a task that says "meeting" isn't about this meeting. */
const GENERIC = new Set(["meeting", "call", "sync", "chat", "busy", "lunch", "event", "hold", "focus", "1:1", "1-1", "one on one"]);

/** A term Todoist's filter syntax can take: its operators and quotes are dropped. */
export function cleanTerm(term: string): string {
  return term.replace(/[&|!()\\,:*#@"'~{}[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
}

/**
 * What to look for in task names: the event's title, each guest's full name and first name.
 * Short or generic words are left out. At most `max` terms, each once (case ignored).
 */
export function prepTerms(eventName: string, names: string[], max = 8): string[] {
  const out: string[] = [];
  const add = (raw: string) => {
    const t = cleanTerm(raw);
    // Needs a letter: "1:1" or "2025" would match half the list.
    if (t.length < 3 || !/\p{L}/u.test(t) || GENERIC.has(t.toLowerCase()) || GENERIC.has(raw.trim().toLowerCase())) return;
    if (out.some((o) => o.toLowerCase() === t.toLowerCase())) return;
    if (out.length < max) out.push(t);
  };
  add(eventName);
  for (const n of names) {
    add(n);
    const first = n.split(/\s+/)[0];
    if (first && first !== n) add(first);
  }
  return out;
}

/** Todoist's filter for any of the terms: `search: a | search: b`. Empty with no terms. */
export function todoistSearchQuery(terms: string[]): string {
  return terms.map((t) => `search: ${cleanTerm(t)}`).filter((q) => q.length > 8).join(" | ");
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Todoist's search matches inside words ("Dan" finds "Dance"); keep tasks where a term is a whole
 * word or phrase, and say which. At most PREP_TASKS, in the order given.
 */
export function matchPrepTasks(
  tasks: { id: string; name: string; url: string }[],
  terms: string[],
): PrepTask[] {
  const res = terms.map((t) => ({ t, re: new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(t)}($|[^\\p{L}\\p{N}])`, "iu") }));
  const out: PrepTask[] = [];
  for (const task of tasks) {
    const hit = res.find((r) => r.re.test(task.name));
    if (hit) out.push({ ...task, matched: hit.t });
    if (out.length >= PREP_TASKS) break;
  }
  return out;
}

/** Checks the route's body: a title and guests, nothing else used. Null when it's not that shape. */
export function parsePrepRequest(body: unknown): { name: string; guests: PrepGuestInput[] } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as { name?: unknown; guests?: unknown };
  if (typeof b.name !== "string" || !Array.isArray(b.guests) || b.guests.length > 200) return null;
  const guests = b.guests.flatMap<PrepGuestInput>((g) =>
    g && typeof g === "object"
      ? [
          {
            email: typeof (g as PrepGuestInput).email === "string" ? (g as PrepGuestInput).email : undefined,
            name: typeof (g as PrepGuestInput).name === "string" ? (g as PrepGuestInput).name : undefined,
            self: (g as PrepGuestInput).self === true,
          },
        ]
      : [],
  );
  return { name: b.name.slice(0, 200), guests };
}

/** "Dec 3" this year, "Dec 3, 2025" otherwise, in the viewer's time zone. */
export function prepDate(at: number, now: number, timeZone?: string): string {
  const d = new Date(at);
  const sameYear =
    new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone }).format(d) ===
    new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone }).format(new Date(now));
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }), timeZone }).format(d);
}
