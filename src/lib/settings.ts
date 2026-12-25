import { cleanOff, type ConnectionKey } from "./connections";
import { DAY_PARTS, type DayPart } from "./day-part";
import { DEFAULT_SPLIT, parseSplit } from "./split";
import { DEFAULT_LAYOUT, parseLayout, type Placement } from "./widgets";
import { WEEKLY_REVIEW_DAYS, type WeeklyReviewDay } from "./weekly-review";

/** The weathers ⚙ Sky weather offers: sky themes never draw cloud cover or fog. */
const SKY_PICKS = ["clear", "drizzle", "rain", "storm", "snow"] as const;

/**
 * Presentation settings — the three knobs the Claude Design component exposed
 * (Appearance / Behavior).
 *
 * Precedence: URL query (`/?theme=dark&density=focused`, still linkable in any
 * state) → the `dashboard_prefs` cookie the in-app panel writes → defaults.
 */

/** Cookie the SettingsPanel writes; read back in `page.tsx`. */
export const PREFS_COOKIE = "dashboard_prefs";

/** What the page renders: "system" follows the viewer's OS light/dark preference; the rest force it. */
export type Theme = "light" | "dark" | "system";
/**
 * What the viewer picks. "timed" follows the sun: light from sunrise, dark from
 * sunset — resolve it with `shownTheme()` before rendering.
 */
export type ThemeChoice = Theme | "timed";
export type TimeFormat = "12-hour" | "24-hour";
export type Density = "comfortable" | "focused";
/** "glass" = translucent frosted cards over an ambient backdrop; "solid" = the reference's opaque cards. */
export type Surface = "glass" | "solid";
/** Ambient animation (weather scene, live clock motion). "off" is fully still. */
export type Motion = "on" | "off";
/** The weather scene (stars, sun, rain, clouds) across the whole page behind frosted cards, or none. Needs Motion on. */
export type Background = "scene" | "plain";
/**
 * How opaque every card (the top card too) is over the page scene with Solid surfaces, day and
 * night: "solid" 100%, "subtle" 97% (default: a hint of sky), "sheer" 85% and "frosted" 60%, both
 * blurred behind. Only with the Scene background, where something shows through.
 */
export type CardOpacity = "solid" | "subtle" | "sheer" | "frosted";
export const CARD_OPACITIES: readonly CardOpacity[] = ["solid", "subtle", "sheer", "frosted"];
/**
 * The same knob for Glass surfaces, kept apart so each surface keeps its own pick: "clear" (thin
 * glass), "frosted" (default: Glass as designed), "milky" (nearly opaque glass) and "solid" (the
 * surface color, no see-through). Covers every card, the top card too.
 */
export type GlassOpacity = "clear" | "frosted" | "milky" | "solid";
export const GLASS_OPACITIES: readonly GlassOpacity[] = ["clear", "frosted", "milky", "solid"];
/** "hide": the calendar tucks away anything more than about an hour past (scroll up or tap to see it); "show": the whole day stays. */
export type PastEvents = "hide" | "show";
/**
 * The top row: "unified" is one scenic card (greeting, clock, weather and its curve); "simple" is
 * that card without the curve (now, high/low, rain or wind); "brief" swaps the curve for a few
 * weather lines that change plans; "classic" is the greeting card beside the weather card.
 */
export type TopRow = "classic" | "unified" | "simple" | "brief";
/** The light theme's palette: "daylight" (off-white, sage) or "clay" (sand, terracotta). Dark is unaffected. */
export type LightPalette = "daylight" | "clay";
/** "cards" is the dashboard's own look; "clean" borrows Todoist's: flat rows, hairlines, sentence-case labels, quiet chrome. */
export type Look = "cards" | "clean";
/** The calendars' look: "dashboard" is the page's own; "google" copies Google Calendar's (solid blocks, cascade, "8 AM"). */
export type CalLook = "dashboard" | "google";
/** "time" colors the sky by the hour and the sun's real position; "plain" keeps one sky all day. */
export type SkyTheme = "time" | "plain";
/** Light theme's daytime sky: "blue" by default (the one place light carries blue), or warm "cream". Dark ignores it. */
export type LightSky = "cream" | "blue";
/** The Todoist and Google Calendar marks before the task and calendar headings: on ("color") or "off". */
export type SourceLogos = "color" | "off";
export const SOURCE_LOGOS: readonly SourceLogos[] = ["color", "off"];
/** The browser tab's title on My day: counts only (safe to screen-share), the next event's name too, or the page's own title. */
export type TabTitle = "counts" | "names" | "off";
export const TAB_TITLES: readonly TabTitle[] = ["counts", "names", "off"];
/** "auto" follows the real sun. A pick holds the sky at that part of the day. */
export type SkyPart = DayPart | "auto";
/** "auto" follows the real weather. A pick changes the sky only, never the forecast text. */
export type SkyWeather = (typeof SKY_PICKS)[number] | "auto";
/** Voice of the "shape of the day" note — see src/lib/day-note.ts. */
export type NoteStyle = "timely" | "gentle" | "plain";
/** "on" hides names, senders, subjects and previews for screen sharing (src/lib/privacy.ts). */
export type Privacy = "on" | "off";
/** Ambient's glance line (src/lib/ambient-glance.ts): names and times, times only (no event names), or off. */
export type AmbientGlanceChoice = "names" | "times" | "off";
export const AMBIENT_GLANCE_CHOICES: readonly AmbientGlanceChoice[] = ["names", "times", "off"];
/** Single-key shortcuts (J, Q, ?, ⇧P, the review and Messages letters): "off" leaves only keys with ⌘/Ctrl/Alt, Esc and arrows (WCAG 2.1.4). */
export type SingleKeys = "on" | "off";
/** The "Do next" suggestion in the prompt slot above Messages (`DoNextPin`): shown, or never. */
export type DoNext = "on" | "off";
/** Focus cycle lengths, focus / AI check-in / break in minutes (`lib/focus-cycle.ts`). */
export type FocusCycle = "30" | "45" | "20";

export interface DashboardSettings {
  theme: ThemeChoice;
  lightPalette: LightPalette;
  look: Look;
  calLook: CalLook;
  timeFormat: TimeFormat;
  density: Density;
  surface: Surface;
  motion: Motion;
  background: Background;
  cardOpacity: CardOpacity;
  glassOpacity: GlassOpacity;
  skyTheme: SkyTheme;
  lightSky: LightSky;
  sourceLogos: SourceLogos;
  tabTitle: TabTitle;
  /** The line under Ambient's clock: the next event and the needs-you count, times only, or off. */
  ambientGlance: AmbientGlanceChoice;
  /** Character-key shortcuts on or off (`characterKeyAllowed` in `lib/shortcuts.ts`). */
  singleKeys: SingleKeys;
  /** "off" never suggests a "Do next" task in the prompt slot. */
  doNext: DoNext;
  focusCycle: FocusCycle;
  skyPart: SkyPart;
  skyWeather: SkyWeather;
  pastEvents: PastEvents;
  topRow: TopRow;
  noteStyle: NoteStyle;
  /** Visible span of the day arc, in whole local hours. 24 = midnight (end of day). */
  dayStart: number;
  dayEnd: number;
  /**
   * Where the weather card's hourly curve starts — independent of the day
   * arc (early-morning weather is rarely worth showing even when the arc
   * itself starts early). Always ends at `dayEnd`.
   */
  weatherStart: number;
  /**
   * From this hour on, nothing points at work: the day note just suggests
   * winding down and the Plan card stops suggesting tasks. 24 = never.
   */
  windDown: number;
  /** The day the weekly review is offered (`lib/weekly-review.ts`): Friday or Sunday afternoon, or never. */
  weeklyReview: WeeklyReviewDay;
  /** Connections turned off in this browser: the page doesn't read them (⚙ → Connections window). */
  off: ConnectionKey[];
  /** Privacy mode: the page redacts every name and preview on the server (⇧P, `?privacy=on`). */
  privacy: Privacy;
  /** The calendar's share of the calendar + tasks row on wide screens, in percent (`lib/split.ts`). */
  split: number;
  /** Prototype: "widgets" makes the area under the top card a grid of resizable widgets (`lib/widgets.ts`). */
  layout: "classic" | "widgets";
  /** The widgets' order and sizes, used when `layout` is "widgets". */
  widgets: Placement[];
}

/**
 * Generic fallback only — `page.tsx` layers `config.arcFrom`/`arcTo` in
 * ahead of these via `parseSettings`'s `stored` argument, so these three
 * rarely apply in practice (see the `weatherStart` note there too).
 */
export const DEFAULT_SETTINGS: DashboardSettings = {
  theme: "system",
  lightPalette: "daylight",
  look: "clean",
  calLook: "dashboard",
  timeFormat: "12-hour",
  density: "comfortable",
  surface: "solid",
  motion: "on",
  background: "scene",
  cardOpacity: "solid",
  glassOpacity: "frosted",
  skyTheme: "time",
  lightSky: "blue",
  sourceLogos: "color",
  tabTitle: "counts",
  ambientGlance: "names",
  singleKeys: "on",
  doNext: "on",
  focusCycle: "30",
  skyPart: "auto",
  skyWeather: "auto",
  pastEvents: "hide",
  topRow: "simple",
  noteStyle: "timely",
  dayStart: 6,
  dayEnd: 22,
  weatherStart: 6,
  windDown: 21,
  weeklyReview: "fri",
  off: [],
  privacy: "off",
  split: DEFAULT_SPLIT,
  layout: "classic",
  widgets: DEFAULT_LAYOUT,
};

/** Settings as rendered: the theme already resolved (see `shownTheme`). */
export type ShownSettings = Omit<DashboardSettings, "theme"> & { theme: Theme };

/** The theme to render right now: "timed" is light between sunrise and sunset (local decimal hours). */
export function shownTheme(theme: ThemeChoice, nowHour: number, sun: { sunrise: number; sunset: number }): Theme {
  if (theme !== "timed") return theme;
  return nowHour >= sun.sunrise && nowHour < sun.sunset ? "light" : "dark";
}

type SearchParams = Record<string, string | string[] | undefined>;

function pick<T extends string>(
  value: string | string[] | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  const v = Array.isArray(value) ? value[0] : value;
  return (allowed as readonly string[]).includes(v ?? "") ? (v as T) : fallback;
}

/** An hour-of-day, 0–24 inclusive (24 = midnight as end-of-day). */
function pickHour(value: string | string[] | undefined, fallback: number): number {
  const v = Array.isArray(value) ? value[0] : value;
  if (v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 24 ? n : fallback;
}

export function parseSettings(
  searchParams: SearchParams,
  stored?: Partial<DashboardSettings>,
): DashboardSettings {
  const base = { ...DEFAULT_SETTINGS, ...stored };

  const dayStart = pickHour(searchParams.dayStart, base.dayStart);
  const dayEnd = pickHour(searchParams.dayEnd, base.dayEnd);
  // A day that doesn't run forward at least an hour breaks the arc's math
  // (division by a ~zero span) — fall back to the last-known-good pair
  // rather than let a malformed pair through. The stored pair (cookie or env)
  // can be malformed too, so the defaults are the last resort.
  const valid = (s: number, e: number) => e - s >= 1;
  const [safeStart, safeEnd] = valid(dayStart, dayEnd)
    ? [dayStart, dayEnd]
    : valid(base.dayStart, base.dayEnd)
      ? [base.dayStart, base.dayEnd]
      : [DEFAULT_SETTINGS.dayStart, DEFAULT_SETTINGS.dayEnd];

  return {
    theme: pick(searchParams.theme, ["light", "dark", "system", "timed"], base.theme),
    lightPalette: pick(searchParams.palette, ["daylight", "clay"], base.lightPalette),
    look: pick(searchParams.look, ["cards", "clean"], base.look),
    calLook: pick(searchParams.cal, ["dashboard", "google"], base.calLook),
    timeFormat: pick(
      searchParams.timeFormat ?? searchParams.time,
      ["12-hour", "24-hour"],
      base.timeFormat,
    ),
    density: pick(
      searchParams.density,
      ["comfortable", "focused"],
      base.density,
    ),
    surface: pick(searchParams.surface, ["glass", "solid"], base.surface),
    motion: pick(searchParams.motion, ["on", "off"], base.motion),
    background: pick(searchParams.background, ["scene", "plain"], base.background),
    cardOpacity: pick(searchParams.opacity, CARD_OPACITIES, base.cardOpacity),
    glassOpacity: pick(searchParams.glass, GLASS_OPACITIES, base.glassOpacity),
    skyTheme: pick(searchParams.skytheme, ["time", "plain"], base.skyTheme),
    lightSky: pick(searchParams.lightsky, ["cream", "blue"], base.lightSky),
    sourceLogos: pick(searchParams.logos, SOURCE_LOGOS, base.sourceLogos),
    tabTitle: pick(searchParams.tabtitle, TAB_TITLES, base.tabTitle),
    ambientGlance: pick(searchParams.glance, AMBIENT_GLANCE_CHOICES, base.ambientGlance),
    singleKeys: pick(searchParams.keys, ["on", "off"], base.singleKeys),
    doNext: pick(searchParams.donext, ["on", "off"], base.doNext),
    focusCycle: pick(searchParams.cycle, ["30", "45", "20"], base.focusCycle),
    skyPart: pick(searchParams.skypart, ["auto", ...DAY_PARTS], base.skyPart),
    skyWeather: pick(searchParams.skyweather, ["auto", ...SKY_PICKS], base.skyWeather),
    pastEvents: pick(searchParams.past, ["hide", "show"], base.pastEvents),
    topRow: pick(searchParams.top, ["classic", "unified", "simple", "brief"], base.topRow),
    noteStyle: pick(searchParams.noteStyle, ["timely", "gentle", "plain"], base.noteStyle),
    dayStart: safeStart,
    dayEnd: safeEnd,
    weatherStart: Math.min(
      pickHour(searchParams.weatherStart, base.weatherStart),
      safeEnd - 1,
    ),
    windDown: pickHour(searchParams.windDown, base.windDown),
    weeklyReview: pick(searchParams.weekly, WEEKLY_REVIEW_DAYS, base.weeklyReview),
    // Only ever from the cookie: a shared link shouldn't switch sources off.
    off: cleanOff(base.off),
    privacy: pick(searchParams.privacy, ["on", "off"], base.privacy),
    split: parseSplit(searchParams.split, parseSplit(base.split, DEFAULT_SPLIT)),
    layout: pick(searchParams.layout, ["classic", "widgets"], base.layout),
    // Only ever from the cookie, like `off`.
    widgets: base.widgets,
  };
}

/** Parse the `dashboard_prefs` cookie value; unknown / malformed fields drop. */
export function readStoredSettings(raw: string | undefined): Partial<DashboardSettings> {
  if (!raw) return {};
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
  const out: Partial<DashboardSettings> = {};
  if (obj.theme === "light" || obj.theme === "dark" || obj.theme === "system" || obj.theme === "timed") {
    out.theme = obj.theme;
  }
  if (obj.lightPalette === "daylight" || obj.lightPalette === "clay") {
    out.lightPalette = obj.lightPalette;
  }
  if (obj.look === "cards" || obj.look === "clean") {
    out.look = obj.look;
  }
  if (obj.calLook === "dashboard" || obj.calLook === "google") {
    out.calLook = obj.calLook;
  }
  if (obj.timeFormat === "12-hour" || obj.timeFormat === "24-hour") {
    out.timeFormat = obj.timeFormat;
  }
  if (obj.density === "comfortable" || obj.density === "focused") {
    out.density = obj.density;
  }
  if (obj.surface === "glass" || obj.surface === "solid") {
    out.surface = obj.surface;
  }
  if (obj.motion === "on" || obj.motion === "off") {
    out.motion = obj.motion;
  }
  if (obj.background === "scene" || obj.background === "plain") {
    out.background = obj.background;
  }
  if (CARD_OPACITIES.includes(obj.cardOpacity as CardOpacity)) {
    out.cardOpacity = obj.cardOpacity as CardOpacity;
  }
  if (GLASS_OPACITIES.includes(obj.glassOpacity as GlassOpacity)) {
    out.glassOpacity = obj.glassOpacity as GlassOpacity;
  }
  if (obj.skyTheme === "time" || obj.skyTheme === "plain") {
    out.skyTheme = obj.skyTheme;
  }
  if (obj.lightSky === "cream" || obj.lightSky === "blue") {
    out.lightSky = obj.lightSky;
  }
  if (SOURCE_LOGOS.includes(obj.sourceLogos as SourceLogos)) {
    out.sourceLogos = obj.sourceLogos as SourceLogos;
  }
  if (TAB_TITLES.includes(obj.tabTitle as TabTitle)) {
    out.tabTitle = obj.tabTitle as TabTitle;
  }
  if (AMBIENT_GLANCE_CHOICES.includes(obj.ambientGlance as AmbientGlanceChoice)) {
    out.ambientGlance = obj.ambientGlance as AmbientGlanceChoice;
  }
  if (obj.singleKeys === "on" || obj.singleKeys === "off") out.singleKeys = obj.singleKeys;
  if (obj.doNext === "on" || obj.doNext === "off") out.doNext = obj.doNext;
  if (obj.focusCycle === "30" || obj.focusCycle === "45" || obj.focusCycle === "20") out.focusCycle = obj.focusCycle;
  if (obj.skyPart === "auto" || DAY_PARTS.includes(obj.skyPart as DayPart)) {
    out.skyPart = obj.skyPart as SkyPart;
  }
  if (obj.skyWeather === "auto" || SKY_PICKS.includes(obj.skyWeather as (typeof SKY_PICKS)[number])) {
    out.skyWeather = obj.skyWeather as SkyWeather;
  }
  if (obj.pastEvents === "hide" || obj.pastEvents === "show") {
    out.pastEvents = obj.pastEvents;
  }
  if (obj.topRow === "classic" || obj.topRow === "unified" || obj.topRow === "simple" || obj.topRow === "brief") {
    out.topRow = obj.topRow;
  }
  if (typeof obj.weeklyReview === "string" && (WEEKLY_REVIEW_DAYS as readonly string[]).includes(obj.weeklyReview)) {
    out.weeklyReview = obj.weeklyReview as WeeklyReviewDay;
  }
  if (obj.noteStyle === "timely" || obj.noteStyle === "gentle" || obj.noteStyle === "plain") {
    out.noteStyle = obj.noteStyle;
  }
  if (typeof obj.dayStart === "number" && obj.dayStart >= 0 && obj.dayStart <= 24) {
    out.dayStart = obj.dayStart;
  }
  if (typeof obj.dayEnd === "number" && obj.dayEnd >= 0 && obj.dayEnd <= 24) {
    out.dayEnd = obj.dayEnd;
  }
  if (typeof obj.weatherStart === "number" && obj.weatherStart >= 0 && obj.weatherStart <= 24) {
    out.weatherStart = obj.weatherStart;
  }
  if (typeof obj.windDown === "number" && obj.windDown >= 0 && obj.windDown <= 24) {
    out.windDown = obj.windDown;
  }
  if (Array.isArray(obj.off)) out.off = cleanOff(obj.off);
  if (obj.privacy === "on" || obj.privacy === "off") out.privacy = obj.privacy;
  if (typeof obj.split === "number") out.split = parseSplit(obj.split, DEFAULT_SPLIT);
  if (obj.layout === "classic" || obj.layout === "widgets") out.layout = obj.layout;
  if (Array.isArray(obj.widgets)) out.widgets = parseLayout(obj.widgets);
  return out;
}

export function use24Hour(settings: DashboardSettings): boolean {
  return settings.timeFormat === "24-hour";
}
