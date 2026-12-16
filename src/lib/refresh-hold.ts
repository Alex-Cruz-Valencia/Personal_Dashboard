/**
 * Refresh hold: the page's 60-second refresh (`AutoRefresh`) waits while you're in the middle of
 * something, so rows never shuffle under the cursor, and runs as soon as you're done.
 *
 * Two kinds of signal:
 * - explicit holds, taken by whatever is open (`holdRefresh`, or the `useRefreshHold` hook):
 *   popovers, the confirm dialog, a message opened in place;
 * - what the page can see for itself (`AutoRefresh` gathers them): a pointer pressed, an HTML
 *   drag, focus in a text field, an open `<dialog>` or `[data-refresh-hold]` element, input in
 *   the last moments.
 *
 * Client state only; the store is module-level and shared by every component on the page.
 */

/** Input this recent still counts as "mid-action" (between the clicks of a double-click, say). */
export const RECENT_INPUT_MS = 2_000;
/** After this long with no input at all, a hold is assumed forgotten and the refresh runs. */
export const IDLE_RELEASE_MS = 5 * 60_000;

export interface HoldSignals {
  /** Explicit holds taken right now. */
  holds: number;
  pointerDown: boolean;
  dragging: boolean;
  /** Focus is in a field that takes typing. */
  typing: boolean;
  /** An open `<dialog>` or a `[data-refresh-hold]` element is on the page. */
  marked: boolean;
  /** Milliseconds since the last pointer or key input (Infinity when there's been none). */
  sinceInput: number;
}

export type HoldReason = "holds" | "pointer" | "drag" | "typing" | "marked" | "recent";

/** Why the refresh should wait, or null to let it run now. Pure. */
export function holdReason(s: HoldSignals): HoldReason | null {
  // Nobody has touched the page in minutes: a hold left open (a popover on a wall screen, focus
  // stuck in a field) mustn't freeze the dashboard for good.
  if (s.sinceInput >= IDLE_RELEASE_MS) return null;
  if (s.dragging) return "drag";
  if (s.pointerDown) return "pointer";
  if (s.holds > 0) return "holds";
  if (s.typing) return "typing";
  if (s.marked) return "marked";
  if (s.sinceInput < RECENT_INPUT_MS) return "recent";
  return null;
}

const TEXT_INPUT_TYPES = new Set(["", "text", "search", "email", "url", "tel", "password", "number", "date", "time", "datetime-local", "month", "week"]);

/** A focused element that takes typing: text inputs, textareas, selects, contenteditable. Pure. */
export function isTypingTarget(el: { tagName?: string; type?: string; isContentEditable?: boolean } | null | undefined): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = (el.tagName ?? "").toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") return TEXT_INPUT_TYPES.has((el.type ?? "").toLowerCase());
  return false;
}

/* ---------- the shared store ---------- */

const holds = new Map<number, string>();
const listeners = new Set<() => void>();
let nextId = 1;

function changed() {
  for (const fn of listeners) fn();
}

/** Take a hold; call the returned function to let go (safe to call twice). */
export function holdRefresh(reason: string): () => void {
  const id = nextId++;
  holds.set(id, reason);
  changed();
  return () => {
    if (holds.delete(id)) changed();
  };
}

/** How many explicit holds are taken now. */
export function activeHolds(): number {
  return holds.size;
}

/** Called whenever a hold is taken or let go. Returns the unsubscribe. */
export function onHoldsChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
