import type { DashboardSettings } from "./settings";

/**
 * Every setting the Settings page and the footer's ⚙ quick menu show: which section it lives in,
 * its label, a one-line description, its options, the URL parameter that can pin it, which pages it
 * affects, and when it is shown. Pure, so both menus and the tests read the same list.
 * Storage and precedence stay in `settings.ts` (URL query → `dashboard_prefs` cookie → env → defaults).
 */

export const SECTION_IDS = ["general", "appearance", "scenery", "calendar", "privacy", "connections", "advanced"] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export interface SectionDef {
  id: SectionId;
  title: string;
  /** One line under the section's heading. */
  blurb: string;
  /** Whether "Reset to defaults" is offered: only sections made of plain cookie settings. */
  resettable: boolean;
}

export const SECTIONS: readonly SectionDef[] = [
  { id: "general", title: "General", blurb: "Time format, the hours the day covers, and how much the task list shows.", resettable: true },
  { id: "appearance", title: "Appearance", blurb: "Theme, palette, style and how cards look.", resettable: true },
  { id: "scenery", title: "Scenery", blurb: "The sky behind the page, the top card and the day note.", resettable: true },
  { id: "calendar", title: "Calendar", blurb: "What the day view keeps and how it tells you about events.", resettable: true },
  { id: "privacy", title: "Privacy", blurb: "Hide names and previews for screen sharing or a public screen.", resettable: false },
  { id: "connections", title: "Connections", blurb: "Every service the dashboard reads, its status, and how to connect it.", resettable: false },
  { id: "advanced", title: "About & advanced", blurb: "The running version, storage and Claude's access through MCP.", resettable: false },
];

export function findSection(raw: string | undefined | null): SectionDef | null {
  return SECTIONS.find((s) => s.id === raw) ?? null;
}

/** "day" = My day, "health" = Health. */
export type PageId = "day" | "health";

type ChoiceKey = {
  [K in keyof DashboardSettings]: DashboardSettings[K] extends string ? K : never;
}[keyof DashboardSettings];
type HourKey = "dayStart" | "dayEnd" | "weatherStart" | "windDown";

interface Base {
  section: SectionId;
  label: string;
  description: string;
  /** Pages it changes. A setting for My day only is hidden from Health's quick menu and tagged on the page. */
  pages: readonly PageId[];
  /** In the footer's ⚙ quick menu. */
  quick?: boolean;
  /** Shown only when this is true; otherwise `hiddenNote` (if any) explains where it went. */
  when?: (s: DashboardSettings) => boolean;
  hiddenNote?: (s: DashboardSettings) => string | null;
}

export interface ChoiceDef extends Base {
  kind: "choice";
  key: ChoiceKey;
  /** URL parameters that pin it, first one canonical (`settings.ts` reads them). */
  params: readonly string[];
  options: readonly (readonly [string, string])[];
  /** Long option lists wrap onto a second line. */
  wrap?: boolean;
  /**
   * The `data-*` attribute on `.morning` this setting drives. Hovering or focusing a choice sets it
   * on the live page at once (`lib/live-preview.ts`), so it can be judged over the real cards and
   * sky before it's saved.
   */
  preview?: "cards" | "glass";
}

export interface HourDef extends Base {
  kind: "hour";
  key: HourKey;
  params: readonly string[];
  min: (s: DashboardSettings) => number;
  max: (s: DashboardSettings) => number;
}

/** Rendered by its own component: event alerts (a browser permission) and the calendar width (dragged). */
export interface CustomDef extends Base {
  kind: "custom";
  id: "alerts" | "split" | "widgets";
  /** Cookie fields it owns, so a section reset clears them too. */
  keys: readonly (keyof DashboardSettings)[];
  params: readonly string[];
}

export type SettingDef = ChoiceDef | HourDef | CustomDef;

const BOTH: readonly PageId[] = ["day", "health"];
const DAY: readonly PageId[] = ["day"];

export const SETTINGS: readonly SettingDef[] = [
  // General
  { kind: "choice", section: "general", key: "timeFormat", params: ["timeFormat", "time"], label: "Time format", description: "How clock times read across the dashboard.", pages: DAY, options: [["12-hour", "12-hour"], ["24-hour", "24-hour"]] },
  { kind: "hour", section: "general", key: "dayStart", params: ["dayStart"], label: "Day starts", description: "The first hour the calendar and weather curve cover.", pages: DAY, min: () => 0, max: (s) => s.dayEnd - 1 },
  { kind: "hour", section: "general", key: "dayEnd", params: ["dayEnd"], label: "Day ends", description: "The last hour they cover. 24 is midnight.", pages: DAY, min: (s) => s.dayStart + 1, max: () => 24 },
  { kind: "hour", section: "general", key: "weatherStart", params: ["weatherStart"], label: "Weather starts", description: "Where the hourly weather curve begins; early hours are rarely worth showing.", pages: DAY, min: () => 0, max: () => 24 },
  { kind: "hour", section: "general", key: "windDown", params: ["windDown"], label: "Wind down at", description: "From this hour the day note suggests winding down and nothing points at work. 24 is never.", pages: DAY, min: () => 0, max: () => 24 },
  { kind: "choice", section: "general", key: "weeklyReview", params: ["weekly"], label: "Weekly review", description: "When a quiet prompt offers to close out the week: done, slipped, next week, Inbox. ⌘K opens it any time.", pages: DAY, options: [["fri", "Friday afternoon"], ["sun", "Sunday afternoon"], ["off", "Off"]] },
  { kind: "choice", section: "general", key: "singleKeys", params: ["keys"], label: "Single-key shortcuts", description: "Letter keys like J, Q, ? and ⇧P, and the letters in the day review, Clarify, Messages and the task menu. Turn them off if you use speech input or press keys by accident; ⌘K, ⌘Z, Esc and the arrows keep working.", pages: BOTH, quick: true, options: [["on", "On"], ["off", "Off"]] },
  { kind: "choice", section: "general", key: "doNext", params: ["donext"], label: "Do next", description: "A suggested next task above Messages when nothing is picked as today's one thing. Off keeps that space for the other prompts.", pages: DAY, quick: true, options: [["on", "On"], ["off", "Off"]] },
  { kind: "choice", section: "general", key: "focusCycle", params: ["cycle"], label: "Focus cycle", description: "Minutes of focus, AI check-in and break. Three blocks, then a 20-minute break. Start one from ⌘K or a task's \"Focus cycle\".", pages: DAY, options: [["30", "30 / 5 / 5"], ["45", "45 / 5 / 10"], ["20", "20 / 5 / 5"]] },
  { kind: "choice", section: "general", key: "density", params: ["density"], label: "Density", description: "Focused hides lower-priority tasks so the list stays short.", pages: DAY, quick: true, options: [["comfortable", "Comfortable"], ["focused", "Focused"]] },

  // Appearance
  { kind: "choice", section: "appearance", key: "theme", params: ["theme"], label: "Theme", description: "Light, dark, your system's choice, or Daylight: light from sunrise to sunset.", pages: BOTH, quick: true, options: [["light", "Light"], ["dark", "Dark"], ["system", "System"], ["timed", "Daylight"]] },
  { kind: "choice", section: "appearance", key: "lightPalette", params: ["palette"], label: "Light palette", description: "The colors light mode uses. Dark mode has one palette.", pages: BOTH, quick: true, options: [["daylight", "Clean daylight"], ["clay", "Desert clay"]] },
  { kind: "choice", section: "appearance", key: "look", params: ["look"], label: "Style", description: "Clean is flat rows and hairlines; Cards gives each section a raised card.", pages: BOTH, options: [["clean", "Clean"], ["cards", "Cards"]] },
  { kind: "choice", section: "appearance", key: "surface", params: ["surface"], label: "Surfaces", description: "Solid cards, or frosted Glass over the sky.", pages: BOTH, options: [["solid", "Solid"], ["glass", "Glass"]] },
  {
    kind: "choice", section: "appearance", key: "cardOpacity", params: ["opacity"], label: "Card opacity", description: "How much of the sky shows through solid cards. Point at a choice to preview it on this page.", pages: BOTH, quick: true, preview: "cards",
    options: [["solid", "Solid"], ["subtle", "Subtle"], ["sheer", "Sheer"], ["frosted", "Frosted"]],
    when: (s) => s.surface === "solid" && s.background === "scene" && s.motion === "on",
    hiddenNote: (s) => (s.surface === "solid" ? "Card opacity appears with the Scene background and Ambient motion (Scenery). With Plain or Still there's nothing behind the cards to see through." : null),
  },
  {
    kind: "choice", section: "appearance", key: "glassOpacity", params: ["glass"], label: "Card opacity", description: "How clear the glass cards are. Point at a choice to preview it on this page.", pages: BOTH, quick: true, preview: "glass",
    options: [["clear", "Clear"], ["frosted", "Frosted"], ["milky", "Milky"], ["solid", "Solid"]],
    when: (s) => s.surface === "glass",
  },
  { kind: "choice", section: "appearance", key: "sourceLogos", params: ["logos"], label: "Source logos", description: "The Todoist and Google Calendar marks before the task and calendar headings.", pages: DAY, options: [["color", "On"], ["off", "Off"]] },
  { kind: "choice", section: "appearance", key: "layout", params: ["layout"], label: "Layout", description: "Preview: Widgets turns the cards under the top card into a grid you can rearrange and resize.", pages: DAY, quick: true, options: [["classic", "Classic"], ["widgets", "Widgets"]] },
  {
    kind: "custom", section: "appearance", id: "widgets", keys: ["widgets"], params: [], label: "Widgets", description: "Which widgets show, in what order and size. Change them with Edit widgets on My day.", pages: DAY,
    when: (s) => s.layout === "widgets",
    hiddenNote: () => "Widgets appears when Layout is Widgets.",
  },
  { kind: "choice", section: "appearance", key: "calLook", params: ["cal"], label: "Calendar look", description: "The dashboard's own calendar blocks, or Google Calendar's.", pages: DAY, options: [["dashboard", "Dashboard"], ["google", "Google"]] },

  // Scenery
  { kind: "choice", section: "scenery", key: "background", params: ["background"], label: "Background", description: "The weather scene behind the page, or a plain canvas.", pages: BOTH, options: [["scene", "Scene"], ["plain", "Plain"]] },
  { kind: "choice", section: "scenery", key: "motion", params: ["motion"], label: "Motion", description: "Ambient animation in the scene and clock. Still turns all of it off.", pages: BOTH, options: [["on", "Ambient"], ["off", "Still"]] },
  { kind: "choice", section: "scenery", key: "skyTheme", params: ["skytheme"], label: "Sky", description: "Color the sky by the time of day and the sun's position, or keep one sky.", pages: BOTH, options: [["time", "Time of day"], ["plain", "Plain"]] },
  {
    kind: "choice", section: "scenery", key: "lightSky", params: ["lightsky"], label: "Light sky", description: "Light mode's midday sky: pale blue or warm cream.", pages: BOTH,
    options: [["blue", "Pale blue"], ["cream", "Cream"]],
    when: (s) => s.skyTheme === "time",
    hiddenNote: () => "Light sky appears when Sky is Time of day.",
  },
  {
    kind: "choice", section: "scenery", key: "skyPart", params: ["skypart"], label: "Sky time", description: "Hold the sky at one part of the day. Changes the sky only, never the clock or greeting.", pages: BOTH, wrap: true,
    options: [["auto", "Auto"], ["dawn", "Dawn"], ["morning", "Morning"], ["noon", "Noon"], ["afternoon", "Afternoon"], ["golden", "Golden"], ["dusk", "Dusk"], ["night", "Night"]],
    when: (s) => s.skyTheme === "time",
    hiddenNote: () => "Sky time appears when Sky is Time of day.",
  },
  { kind: "choice", section: "scenery", key: "skyWeather", params: ["skyweather"], label: "Sky weather", description: "Hold the sky's weather. The forecast text always stays real.", pages: BOTH, wrap: true, options: [["auto", "Auto"], ["clear", "Clear"], ["drizzle", "Drizzle"], ["rain", "Rain"], ["storm", "Storm"], ["snow", "Snow"]] },
  { kind: "choice", section: "scenery", key: "topRow", params: ["top"], label: "Top row", description: "The top card: the weather curve, a simple or brief summary, or the classic two cards.", pages: DAY, options: [["unified", "Curve"], ["simple", "Simple"], ["brief", "Brief"], ["classic", "Classic"]] },
  { kind: "choice", section: "scenery", key: "noteStyle", params: ["noteStyle"], label: "Day note", description: "The voice of the note about the shape of your day.", pages: DAY, options: [["timely", "Timely"], ["gentle", "Gentle"], ["plain", "Plain"]] },

  // Calendar
  { kind: "choice", section: "calendar", key: "pastEvents", params: ["past"], label: "Past events", description: "Tuck away events more than about an hour past, or keep the whole day.", pages: DAY, options: [["hide", "Tuck away"], ["show", "Show"]] },
  { kind: "custom", section: "calendar", id: "alerts", keys: [], params: [], label: "Event alerts", description: "A notification before each event you're going to, at its own Google reminder if it has one within the hour, else 10 min before. Skips events you declined or haven't answered. Only while this tab is open; saved in this browser.", pages: DAY },
  { kind: "custom", section: "calendar", id: "split", keys: ["split"], params: ["split"], label: "Calendar width", description: "The calendar's share of the row beside your tasks. Drag the gap between them on My day to change it.", pages: DAY },

  // Privacy
  { kind: "choice", section: "privacy", key: "privacy", params: ["privacy"], label: "Privacy mode", description: "Hides names, senders, subjects and previews before the page leaves the server. Shortcut: ⇧P.", pages: BOTH, quick: true, options: [["off", "Off"], ["on", "Hide details"]] },
  { kind: "choice", section: "privacy", key: "tabTitle", params: ["tabtitle"], label: "Tab title", description: "A glance in the browser tab: how soon the next event is and how many tasks are due. Counts only is safe to share your screen; Privacy mode always uses it.", pages: DAY, options: [["counts", "Counts only"], ["names", "With event name"], ["off", "Off"]] },
  { kind: "choice", section: "privacy", key: "ambientGlance", params: ["glance"], label: "Ambient glance", description: "The quiet line under Ambient's full-screen clock: the next event and how many things need you. Times only leaves out event names, for a screen others can see.", pages: DAY, options: [["names", "Names and times"], ["times", "Times only"], ["off", "Off"]] },
];

export function sectionSettings(section: SectionId): SettingDef[] {
  return SETTINGS.filter((d) => d.section === section);
}

/** Whether a setting shows with these values, and the line that explains it when it doesn't. */
export function visibility(def: SettingDef, s: DashboardSettings): { shown: boolean; note: string | null } {
  if (!def.when || def.when(s)) return { shown: true, note: null };
  return { shown: false, note: def.hiddenNote?.(s) ?? null };
}

/** The ⚙ quick menu: frequent settings that apply to the page it opens on. */
export function quickSettings(page: PageId): SettingDef[] {
  return SETTINGS.filter((d) => d.quick && d.pages.includes(page));
}

/**
 * What the ⚙ quick menu shows with these settings: the choices that apply now, and for one that
 * doesn't, its note instead (Card opacity with a plain background says why there's nothing to set),
 * in the same place. A setting with nothing to say is left out.
 */
export function quickRows(page: PageId, s: DashboardSettings): ({ def: ChoiceDef; note: null } | { def: ChoiceDef; note: string })[] {
  const out: ({ def: ChoiceDef; note: null } | { def: ChoiceDef; note: string })[] = [];
  for (const def of quickSettings(page)) {
    if (def.kind !== "choice") continue;
    const { shown, note } = visibility(def, s);
    if (shown) out.push({ def, note: null });
    else if (note) out.push({ def, note });
  }
  return out;
}

/** Cookie fields a section owns, for its reset. */
export function sectionKeys(section: SectionId): (keyof DashboardSettings)[] {
  return sectionSettings(section).flatMap((d) => (d.kind === "custom" ? [...d.keys] : [d.key]));
}

/**
 * Reset a section: drop its fields from what's stored, so the deployment's env and the defaults
 * apply again (never write the defaults themselves; `DASHBOARD_ARC_FROM` should still count).
 * Returns the new stored object and what it dropped, for undo.
 */
export function resetSection(stored: Partial<DashboardSettings>, section: SectionId): { next: Partial<DashboardSettings>; dropped: Partial<DashboardSettings> } {
  const keys = new Set<string>(sectionKeys(section));
  const next: Record<string, unknown> = {};
  const dropped: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(stored)) (keys.has(k) ? dropped : next)[k] = v;
  return { next: next as Partial<DashboardSettings>, dropped: dropped as Partial<DashboardSettings> };
}

export type Query = Record<string, string | string[] | undefined>;

/** The settings a URL parameter is pinning right now: the page shows them, but a change won't show until the link's parameter goes. */
export function pinnedByUrl(query: Query): Map<keyof DashboardSettings, string> {
  const out = new Map<keyof DashboardSettings, string>();
  for (const def of SETTINGS) {
    for (const p of def.params) {
      if (query[p] === undefined) continue;
      for (const k of def.kind === "custom" ? def.keys : [def.key]) out.set(k, p);
      break;
    }
  }
  return out;
}

/** URL parameters carried from page to page: every setting's, plus location previews. */
export const CARRIED_PARAMS: readonly string[] = [...new Set([...SETTINGS.flatMap((d) => d.params), "lat", "lon", "tz"])];

/** Just the carried parameters of a query, as a string ("" or "?theme=dark"). */
export function carriedQuery(query: Query, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  for (const k of CARRIED_PARAMS) {
    const v = query[k];
    const one = Array.isArray(v) ? v[0] : v;
    if (one !== undefined) p.set(k, one);
  }
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return p.size ? `?${p}` : "";
}

/** Where the Settings page was opened from; anything else is My day. */
export function settingsFrom(raw: string | string[] | undefined): PageId {
  return (Array.isArray(raw) ? raw[0] : raw) === "health" ? "health" : "day";
}

export function settingsHref(section: SectionId | null, query: Query, from: PageId): string {
  return `/settings${section ? `/${section}` : ""}${carriedQuery(query, from === "health" ? { from } : {})}`;
}

export function backHref(query: Query, from: PageId): string {
  return `${from === "health" ? "/health" : "/"}${carriedQuery(query)}`;
}

/** A page you can be on: the two dashboards, or Settings. */
export type PlaceId = PageId | "settings";

export interface PlaceLink {
  id: PlaceId;
  label: string;
  href: string;
}

/**
 * Where the footer's ⚙ menu can take you from `here`: My day, Health and Settings, minus the page
 * you're on. Links keep the presentation and location overrides (`CARRIED_PARAMS`), never preview or
 * auth parameters; Settings remembers which dashboard opened it (`from`) so its back link returns there.
 */
export function placeLinks(here: PlaceId, query: Query, from: PageId): PlaceLink[] {
  const carried = carriedQuery(query);
  const all: PlaceLink[] = [
    { id: "day", label: "My day", href: `/${carried}` },
    { id: "health", label: "Health", href: `/health${carried}` },
    { id: "settings", label: "Settings", href: settingsHref(null, query, here === "settings" ? from : here) },
  ];
  return all.filter((l) => l.id !== here);
}

/** The same page without one parameter: "use my saved setting" for a pinned one. */
export function withoutParam(path: string, query: Query, param: string): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (k === param || v === undefined) continue;
    p.set(k, Array.isArray(v) ? v[0] : v);
  }
  return `${path}${p.size ? `?${p}` : ""}`;
}
