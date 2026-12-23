import { isTypingTarget } from "./meeting-link";
import type { Channel, MessageAction } from "./messages";

/**
 * Keyboard-first (C16): one place that says which single keys do what, where. The day review,
 * Clarify and the open Messages card read their keys from here, the `?` overlay lists them, and the
 * ⌘K menu finds them. Pure, so the same table drives behavior, hints and tests.
 *
 * The vocabulary is shared: J / K move, D done, T tomorrow (a task in Clarify and Messages, where
 * there's no date), L later, A archive (accept in Clarify), E open, Esc back out. Keys only count
 * while focus is inside their panel (`data-keyscope`), never in a field and never with ⌘/Ctrl/Alt,
 * so ⌘K, ⌘Z and the calendar's page-wide J (Join) keep working.
 */

export type ShortcutScope = "page" | "review" | "clarify" | "messages";

export interface Shortcut {
  /** As shown: "J", "↓", "⌘K". */
  keys: string[];
  does: string;
}

export interface ShortcutGroup {
  scope: ShortcutScope;
  title: string;
  /** When the group's keys count. */
  when: string;
  items: Shortcut[];
}

export const SHORTCUTS: ShortcutGroup[] = [
  {
    scope: "page",
    title: "Anywhere",
    when: "Outside a text field",
    items: [
      { keys: ["⌘K"], does: "Go to a page or setting" },
      { keys: ["⌘Z"], does: "Undo the last change" },
      { keys: ["Q"], does: "Quick add a task" },
      { keys: ["?"], does: "Show these shortcuts" },
      { keys: ["⇧P"], does: "Privacy mode on or off" },
      { keys: ["J"], does: "Join the call on the calendar's Now line, when there is one" },
    ],
  },
  {
    scope: "review",
    title: "Day review",
    when: "While the review is open",
    items: [
      { keys: ["J", "↓"], does: "Skip to the next task" },
      { keys: ["K", "↑"], does: "Back to the last one skipped" },
      { keys: ["N"], does: "Today (morning review)" },
      { keys: ["T"], does: "Tomorrow" },
      { keys: ["W"], does: "Next week" },
      { keys: ["P"], does: "Pick a day" },
      { keys: ["S"], does: "Someday" },
      { keys: ["D"], does: "Done" },
      { keys: ["E"], does: "Edit the task" },
      { keys: ["X"], does: "Delete (asks first)" },
      { keys: ["Esc"], does: "Back to tasks" },
    ],
  },
  {
    scope: "clarify",
    title: "Clarify",
    when: "While Clarify is open",
    items: [
      { keys: ["J", "↓"], does: "Next item" },
      { keys: ["K", "↑"], does: "Previous item" },
      { keys: ["A"], does: "Accept the suggestion" },
      { keys: ["C"], does: "Edit the title (a task, waiting or someday), or change the rest" },
      { keys: ["Enter"], does: "In the title: accept with that title" },
      { keys: ["T", "E", "R", "F", "W", "S", "D", "X"], does: "Task, event, reply, file, waiting, someday, done, trash" },
      { keys: ["1–4"], does: "Answer the question on screen" },
      { keys: ["L"], does: "Later: hide it until tomorrow" },
      { keys: ["Esc"], does: "Leave a field, then leave Clarify (twice when you changed something)" },
    ],
  },
  {
    scope: "messages",
    title: "Messages",
    when: "While a row in the open card has focus",
    items: [
      { keys: ["J", "↓"], does: "Next message" },
      { keys: ["K", "↑"], does: "Previous message" },
      { keys: ["E", "Enter"], does: "Open or close the whole message" },
      { keys: ["R"], does: "Reply in Gmail or Slack" },
      { keys: ["A"], does: "Archive (Slack: mark read)" },
      { keys: ["T"], does: "Make a task" },
      { keys: ["L"], does: "Later, at the default time (▾ on the button for others)" },
    ],
  },
];

/** The one-line hint a panel shows under its buttons. With single keys off, only the arrows are left to name. */
export function hintLine(scope: "review" | "messages", keysOn = true): string {
  if (!keysOn) return scope === "review" ? "↑ / ↓ move · Esc back · single-key shortcuts are off" : "↑ / ↓ move · single-key shortcuts are off";
  return scope === "review"
    ? "J / K move · T tomorrow · W next week · P pick · S someday · D done · E edit · ? all keys"
    : "J / K move · E open · R reply · A archive · T task · L later · ? all keys";
}

interface KeyLike {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  defaultPrevented?: boolean;
}

/*
 * Single-key shortcuts off switch (WCAG 2.1.4, R26): ⚙ General → Single-key shortcuts
 * (`settings.singleKeys`). `SingleKeysSync` (mounted by `Footline` on every page) copies the setting
 * here, and every listener that acts on a character key asks `characterKeyAllowed` first. Keys with
 * ⌘/Ctrl/Alt, Escape, Enter, Tab and the arrows don't count as character keys, so ⌘K, ⌘Z, Esc and
 * arrows in menus keep working with the switch off.
 */
let characterKeysOn = true;
const keyListeners = new Set<() => void>();

/** Called with the page's setting; the listeners read it at key time, so a change applies at once. */
export function setCharacterKeys(on: boolean): void {
  if (on === characterKeysOn) return;
  characterKeysOn = on;
  keyListeners.forEach((l) => l());
}

/** Whether single-key shortcuts are on in this page (for hints that name keys). */
export const characterKeysEnabled = (): boolean => characterKeysOn;

/** For `useSyncExternalStore`: hints re-render when the switch changes. */
export function subscribeCharacterKeys(cb: () => void): () => void {
  keyListeners.add(cb);
  return () => {
    keyListeners.delete(cb);
  };
}

/** A printable key (letter, digit, punctuation, "?" and ⇧P too) with no ⌘/Ctrl/Alt: what 2.1.4 covers. */
export function isCharacterKey(e: Pick<KeyLike, "key" | "metaKey" | "ctrlKey" | "altKey">): boolean {
  return e.key.length === 1 && e.key !== " " && !e.metaKey && !e.ctrlKey && !e.altKey;
}

/** False only for a character key while single-key shortcuts are off. */
export function characterKeyAllowed(e: Pick<KeyLike, "key" | "metaKey" | "ctrlKey" | "altKey">, on: boolean = characterKeysOn): boolean {
  return on || !isCharacterKey(e);
}

/**
 * The key a panel should act on, lowercased, or null when it isn't one: a modifier is held (⌘K,
 * ⌘Z, ⇧P stay theirs; Shift alone is allowed for "?"), someone else already handled it, focus
 * is in a text field, or it's a character key while single-key shortcuts are off.
 */
export function plainKey(e: KeyLike, target: { tagName?: string; isContentEditable?: boolean } | null): string | null {
  if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return null;
  if (!characterKeyAllowed(e)) return null;
  if (isTypingTarget(target)) return null;
  if (e.key === "ArrowDown") return "j";
  if (e.key === "ArrowUp") return "k";
  return e.key.length === 1 ? e.key.toLowerCase() : e.key;
}

export type ReviewKeyAction = "next" | "back" | "today" | "tomorrow" | "nextweek" | "pick" | "someday" | "done" | "edit" | "delete" | "exit";

const REVIEW: Record<string, ReviewKeyAction> = {
  j: "next",
  k: "back",
  n: "today",
  t: "tomorrow",
  w: "nextweek",
  p: "pick",
  s: "someday",
  d: "done",
  e: "edit",
  x: "delete",
  Delete: "delete",
  Escape: "exit",
};

/** What a key does in the day review. "today" only in the morning: at night the choice isn't there. */
export function reviewKeyAction(key: string, mode: "morning" | "night"): ReviewKeyAction | null {
  const action = REVIEW[key] ?? null;
  return action === "today" && mode !== "morning" ? null : action;
}

export type MessageKeyAction = "next" | "prev" | "open" | MessageAction;

/** What a key does on a focused Messages row. A is the channel's clearing action (archive or mark read). */
export function messageKeyAction(key: string, channel: Channel, available: readonly MessageAction[]): MessageKeyAction | null {
  if (key === "j") return "next";
  if (key === "k") return "prev";
  if (key === "e") return "open"; // Enter on a row is the row's own (it's a button)
  const want: MessageAction | null =
    key === "r" ? "reply" : key === "t" ? "task" : key === "l" ? "later" : key === "a" ? (channel === "slack" ? "read" : "archive") : null;
  return want && available.includes(want) ? want : null;
}

/** The index J / K land on from `at` (-1 = nothing focused yet), clamped to the list. */
export function stepIndex(at: number, by: 1 | -1, length: number): number {
  if (length <= 0) return -1;
  if (at < 0) return by > 0 ? 0 : length - 1;
  return Math.min(length - 1, Math.max(0, at + by));
}

/** "?" opens the overlay: Shift+/ on most layouts, so Shift is allowed here. */
export function isHelpKey(e: KeyLike & { shiftKey?: boolean }, target: { tagName?: string; isContentEditable?: boolean } | null): boolean {
  return e.key === "?" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.defaultPrevented && !isTypingTarget(target) && characterKeyAllowed(e);
}

/** Every shortcut as one searchable line for ⌘K: "J — Skip to the next task (Day review)". */
export function shortcutEntries(): { id: string; title: string; keywords: string; scope: ShortcutScope }[] {
  return SHORTCUTS.flatMap((g) =>
    g.items.map((s, i) => ({
      id: `shortcut:${g.scope}:${i}`,
      title: `${s.keys.join(" / ")} — ${s.does}`,
      keywords: `keyboard shortcut key ${g.title} ${s.does}`,
      scope: g.scope,
    })),
  );
}
