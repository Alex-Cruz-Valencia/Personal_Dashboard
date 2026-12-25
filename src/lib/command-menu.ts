import type { DashboardSettings } from "./settings";
import { shortcutEntries } from "./shortcuts";
import { WEEKLY_EVENT } from "./weekly-review";

/** Starts a focus cycle on My day (`FocusProvider` listens). */
export const FOCUS_CYCLE_EVENT = "dashboard:focus-cycle";
import { carriedQuery, SECTIONS, SETTINGS, settingsHref, visibility, type PageId, type Query } from "./settings-registry";

/**
 * The ⌘K menu (Settings phase 5): jump to a page, a settings section or one setting, or set a
 * choice right there ("dark" → Theme: Dark). Built from the same registry as the Settings page, so
 * a new setting shows up here on its own. Pure; the menu (`CommandMenu.tsx`) renders and runs it.
 */

export type CommandKind = "action" | "page" | "section" | "setting" | "option" | "shortcut";

export interface Command {
  id: string;
  kind: CommandKind;
  title: string;
  /** Where it lives or what it does, shown on the right. */
  hint: string;
  /** Extra words it matches (section, description, the setting's name for an option). */
  keywords: string;
  /** Navigation target, or… */
  href?: string;
  /** …a window event to dispatch on this page (the weekly review, the shortcuts overlay), or… */
  event?: string;
  /** …a cookie change to apply in place. */
  patch?: Partial<DashboardSettings>;
  /** For an option: the value in use now. */
  current?: boolean;
  /** …or something to open on this page ("quick-add"). */
  action?: "quick-add";
}

/** The `?` overlay's open event, fired by the menu's shortcut entries. */
export const SHORTCUTS_EVENT = "dashboard:shortcuts";

/** The page a menu is opened on, for "from" links and which page entries to list. */
export type MenuPage = PageId | "settings";

export function buildCommands(settings: DashboardSettings, query: Query, from: PageId, healthPage = true, quickAdd = false): Command[] {
  const carried = carriedQuery(query);
  const out: Command[] = [
    ...(quickAdd ? [{ id: "action:quick-add", kind: "action" as const, title: "Add a task", hint: "Q", keywords: "quick add new task todo todoist capture", action: "quick-add" as const }] : []),
    { id: "page:day", kind: "page", title: "My day", hint: "Page", keywords: "home today calendar tasks", href: `/${carried}` },
    ...(healthPage ? [{ id: "page:health", kind: "page" as const, title: "Health", hint: "Page", keywords: "training workouts nutrition water", href: `/health${carried}` }] : []),
    ...(from === "day"
      ? [{ id: "action:focus-cycle", kind: "action" as const, title: "Start a focus cycle", hint: "My day", keywords: "pomodoro timer focus ai check-in break deep work", event: FOCUS_CYCLE_EVENT }]
      : []),
    { id: "page:settings", kind: "page", title: "All settings", hint: "Page", keywords: "preferences options", href: settingsHref(null, query, from) },
    // On My day it opens in place; elsewhere it goes to My day, which opens it from the link.
    {
      id: "action:weekly-review",
      kind: "action",
      title: "Weekly review",
      hint: "My day",
      keywords: "week close out slipped overdue next week done completed clarify inbox",
      ...(from === "day" ? { event: WEEKLY_EVENT } : { href: `/${carriedQuery(query, { review: "week" })}` }),
    },
  ];
  out.push({ id: "shortcuts", kind: "shortcut", title: "Keyboard shortcuts", hint: "?", keywords: "keys hotkeys keyboard help", event: SHORTCUTS_EVENT });
  for (const s of shortcutEntries()) out.push({ id: s.id, kind: "shortcut", title: s.title, hint: "Shortcut", keywords: s.keywords, event: SHORTCUTS_EVENT });
  for (const s of SECTIONS) {
    out.push({ id: `section:${s.id}`, kind: "section", title: s.title, hint: "Settings", keywords: s.blurb, href: settingsHref(s.id, query, from) });
  }
  for (const def of SETTINGS) {
    const key = def.kind === "custom" ? def.id : def.key;
    const section = SECTIONS.find((s) => s.id === def.section)!.title;
    const shown = visibility(def, settings).shown;
    // Two settings can share a label (Card opacity on Solid and on Glass): list the one that applies.
    if (!shown && SETTINGS.some((d) => d !== def && d.label === def.label && visibility(d, settings).shown)) continue;
    out.push({
      id: `setting:${key}`,
      kind: "setting",
      title: def.label,
      hint: section,
      keywords: `${section} ${def.description}`,
      href: `${settingsHref(def.section, query, from)}#set-${key}`,
    });
    if (def.kind !== "choice" || !shown) continue;
    for (const [value, label] of def.options) {
      out.push({
        id: `option:${def.key}:${value}`,
        kind: "option",
        title: `${def.label}: ${label}`,
        hint: settings[def.key] === value ? "Current" : "Set now",
        keywords: `${label} ${def.label} ${section}`,
        patch: { [def.key]: value } as Partial<DashboardSettings>,
        current: settings[def.key] === value,
      });
    }
  }
  return out;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
const RANK: Record<CommandKind, number> = { action: 0, page: 1, section: 2, setting: 3, option: 4, shortcut: 5 };

function score(c: Command, tokens: string[]): number {
  const title = norm(c.title);
  const words = title.split(/[^a-z0-9]+/);
  const extra = norm(c.keywords);
  let total = 0;
  for (const t of tokens) {
    if (title.startsWith(t)) total += 4;
    else if (words.some((w) => w.startsWith(t))) total += 3;
    else if (title.includes(t)) total += 2;
    else if (extra.includes(t)) total += 0.5;
    else return 0;
  }
  // A shortcut line is reference ("Q — Quick add a task"): it shows, but below the thing it names.
  return c.kind === "shortcut" ? total / 2 : total;
}

/**
 * Commands matching what's typed: every word must match somewhere; title starts beat word starts
 * beat anywhere; then actions, pages, sections, settings, options. With nothing typed: actions,
 * pages and sections only (options would swamp the list).
 */
export function searchCommands(all: readonly Command[], text: string, limit = 12): Command[] {
  const tokens = norm(text).split(/\s+/).filter(Boolean);
  if (!tokens.length) return all.filter((c) => c.kind === "action" || c.kind === "page" || c.kind === "section").slice(0, limit);
  return all
    .map((c, i) => ({ c, i, s: score(c, tokens) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || RANK[a.c.kind] - RANK[b.c.kind] || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.c);
}

