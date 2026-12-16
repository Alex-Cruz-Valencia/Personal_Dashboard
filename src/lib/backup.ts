import { readLater } from "./clarify-session";
import { HEALTH_STORAGE_KEY, readHealthJournal } from "./health";
import { readStoredSettings, type DashboardSettings } from "./settings";
import { SETTINGS } from "./settings-registry";

/**
 * Settings → About & advanced → Export / Import: one JSON file holding this browser's saved settings
 * (the `dashboard_prefs` cookie) and its `dashboard_*` localStorage, so a second device or a fresh
 * browser can pick them up. Pure, so the format and every check are tested.
 *
 * What never goes in: tokens, keys, anything from the server (mail, tasks, events), and nothing a
 * service could read back. The file is the browser's own state, nothing more.
 * Import runs every part through the same parser the page uses when it reads that key, drops what
 * fails, and only ever adds or replaces: a part the file doesn't have is left alone.
 */

export const BACKUP_APP = "morning-dashboard";
export const BACKUP_VERSION = 1;
/** Far above a real export (a year of check-ins is ~60 KB); anything bigger isn't one. */
export const MAX_BACKUP_BYTES = 1_000_000;

type LocalKind = "until-map" | "health" | "clarify-later" | "review-later" | "weekly-review" | "on-off" | "open" | "focus";

export interface LocalPart {
  key: string;
  label: string;
  kind: LocalKind;
}

/**
 * Every localStorage key the export carries. `dashboard_alerted` (alerts already shown today) is
 * left out on purpose: it's a few hours of bookkeeping, and importing it could silence an alert.
 */
export const LOCAL_PARTS: readonly LocalPart[] = [
  { key: HEALTH_STORAGE_KEY, label: "Health goals and check-ins", kind: "health" },
  { key: "dashboard_hidden_banners", label: "Hidden all-day banners", kind: "until-map" },
  { key: "dashboard_hidden_upnext", label: "Hidden Next lines", kind: "until-map" },
  { key: "dashboard_ok_conflicts", label: "Conflicts marked “It’s fine”", kind: "until-map" },
  { key: "dashboard_snoozed", label: "Snoozed replies", kind: "until-map" },
  { key: "dashboard_clarify_later", label: "Clarify items set for later", kind: "clarify-later" },
  { key: "dashboard_review_later", label: "Day review put off", kind: "review-later" },
  { key: "dashboard_weekly_review", label: "Weekly review done or put off", kind: "weekly-review" },
  { key: "dashboard_alerts", label: "Event alerts", kind: "on-off" },
  { key: "dashboard_messages_open", label: "Messages opened", kind: "open" },
  { key: "dashboard_focus", label: "Focus timer", kind: "focus" },
];

export interface Backup {
  app: typeof BACKUP_APP;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  /** The saved settings only: no URL overrides, no deployment defaults. */
  settings: Partial<DashboardSettings>;
  /** localStorage key → its value, parsed where it's JSON so the file reads plainly. */
  local: Record<string, unknown>;
}

/** What `parseBackup` hands back: values ready to write, every one already checked. */
export interface CheckedBackup {
  exportedAt: string | null;
  settings: Partial<DashboardSettings>;
  /** localStorage key → the exact string to store. */
  local: Record<string, string>;
  /** Parts of the file that didn't pass their check, by label. */
  skipped: string[];
}

export type ParsedBackup = { ok: true; backup: CheckedBackup } | { ok: false; error: string };

const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const JSON_KINDS: ReadonlySet<LocalKind> = new Set(["until-map", "health", "clarify-later", "focus"]);

/** The file's contents from what this browser holds now. Unknown keys and unreadable values are left out. */
export function buildBackup(input: { settings: Partial<DashboardSettings>; local: Record<string, string | null | undefined>; now: Date }): Backup {
  const local: Record<string, unknown> = {};
  for (const part of LOCAL_PARTS) {
    const raw = input.local[part.key];
    if (raw == null) continue;
    if (!JSON_KINDS.has(part.kind)) {
      local[part.key] = raw;
      continue;
    }
    try {
      local[part.key] = JSON.parse(raw);
    } catch {
      /* a broken value isn't worth carrying */
    }
  }
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: input.now.toISOString(),
    // Through the parser on the way out too, so a stray field in the cookie never lands in the file.
    settings: readStoredSettings(JSON.stringify(input.settings)),
    local,
  };
}

/** "dashboard-settings-2026-12-16.json" */
export function backupFileName(now: Date): string {
  return `dashboard-settings-${now.toISOString().slice(0, 10)}.json`;
}

/** One localStorage value from the file → the string to store, or null when it fails the key's check. */
export function checkLocal(kind: LocalKind, value: unknown, ctx: { now: number; todayIso: string }): string | null {
  switch (kind) {
    case "until-map": {
      if (!isObject(value)) return null;
      const out: Record<string, number> = {};
      for (const [k, t] of Object.entries(value)) {
        // Expired entries are dropped, as each reader does when it loads.
        if (k.length <= 400 && typeof t === "number" && Number.isFinite(t) && t > ctx.now) out[k] = t;
      }
      return JSON.stringify(out);
    }
    case "health": {
      // An object with days, or it isn't a journal: an empty one would wipe real check-ins.
      if (!isObject(value) || !isObject(value.days)) return null;
      return JSON.stringify(readHealthJournal(JSON.stringify(value)));
    }
    case "clarify-later":
      return isObject(value) ? JSON.stringify(readLater(JSON.stringify(value), ctx.todayIso)) : null;
    case "review-later":
      return typeof value === "string" && /^\d{4}-\d{2}-\d{2}:(morning|night)$/.test(value) ? value : null;
    case "weekly-review":
      return typeof value === "string" && /^\d{4}-\d{2}-\d{2}:week$/.test(value) ? value : null;
    case "on-off":
      return value === "on" || value === "off" ? value : null;
    case "open":
      return value === "1" || value === "0" ? value : null;
    case "focus": {
      if (!isObject(value)) return null;
      const { name, durationMs, startHour, endsAt, remainingMs } = value;
      const num = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0;
      if (typeof name !== "string" || name.length > 500 || !num(durationMs) || !num(startHour) || !num(remainingMs)) return null;
      if (endsAt !== null && !num(endsAt)) return null;
      return JSON.stringify({ name, durationMs, startHour, endsAt, remainingMs });
    }
  }
}

/** A file's text → checked values, or why it isn't a backup at all. */
export function parseBackup(text: string, ctx: { now: number; todayIso: string }): ParsedBackup {
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, error: "That file is too big to be a dashboard export." };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't JSON." };
  }
  if (!isObject(data) || data.app !== BACKUP_APP) return { ok: false, error: "That file isn't a dashboard export." };
  if (data.version !== BACKUP_VERSION) return { ok: false, error: "That export is from a newer version of the dashboard. Update this one first." };

  const skipped: string[] = [];
  const settings = isObject(data.settings) ? readStoredSettings(JSON.stringify(data.settings)) : {};
  if (isObject(data.settings)) {
    const dropped = Object.keys(data.settings).filter((k) => !(k in settings));
    if (dropped.length) skipped.push(`${dropped.length} setting${dropped.length === 1 ? "" : "s"} this version doesn't know`);
  }

  const local: Record<string, string> = {};
  const fileLocal = isObject(data.local) ? data.local : {};
  for (const part of LOCAL_PARTS) {
    if (!(part.key in fileLocal)) continue;
    const checked = checkLocal(part.kind, fileLocal[part.key], ctx);
    if (checked === null) skipped.push(part.label);
    else local[part.key] = checked;
  }
  // Anything else under local is ignored: only keys the dashboard reads can be written.
  const unknown = Object.keys(fileLocal).filter((k) => !LOCAL_PARTS.some((p) => p.key === k));
  if (unknown.length) skipped.push(`${unknown.length} unknown browser key${unknown.length === 1 ? "" : "s"}`);

  const exportedAt = typeof data.exportedAt === "string" && !Number.isNaN(Date.parse(data.exportedAt)) ? data.exportedAt : null;
  return { ok: true, backup: { exportedAt, settings, local, skipped } };
}

export interface Change {
  /** Stable for React keys: the setting or the localStorage key. */
  id: string;
  label: string;
  from: string;
  to: string;
}

/** Names for the cookie fields the registry doesn't list as plain choices. */
const OTHER_LABELS: Partial<Record<keyof DashboardSettings, string>> = {
  split: "Calendar width",
  widgets: "Widgets",
  off: "Connections turned off",
};

function settingLabel(key: keyof DashboardSettings): string {
  return OTHER_LABELS[key] ?? SETTINGS.find((d) => d.kind !== "custom" && d.key === key)?.label ?? key;
}

/** A value in words: the option's own label where the registry has one. */
function settingValue(key: keyof DashboardSettings, value: unknown): string {
  if (value === undefined) return "Default";
  const def = SETTINGS.find((d) => d.kind === "choice" && d.key === key);
  if (def?.kind === "choice") return def.options.find(([v]) => v === value)?.[1] ?? String(value);
  if (key === "split") return `${value}%`;
  if (key === "off") return (value as string[]).length ? (value as string[]).join(", ") : "None";
  if (key === "widgets") return `${(value as unknown[]).length} widgets`;
  if (typeof value === "number") return `${value}:00`;
  return String(value);
}

/** How much a stored value holds, in words: never its contents (they can carry names). */
export function describeLocal(kind: LocalKind, raw: string | null | undefined): string {
  if (raw == null) return "Nothing";
  if (kind === "on-off") return raw === "on" ? "On" : "Off";
  if (kind === "open") return raw === "1" ? "Open" : "Closed";
  if (kind === "review-later") return `Until after ${raw.replace(":", " ")}`;
  if (kind === "weekly-review") return `Hidden for the week of ${raw.replace(":week", "")}`;
  try {
    const v = JSON.parse(raw) as unknown;
    if (kind === "focus") return isObject(v) ? "A session" : "Nothing";
    if (kind === "health" && isObject(v)) {
      const days = isObject(v.days) ? Object.keys(v.days).length : 0;
      return `${days} check-in${days === 1 ? "" : "s"}`;
    }
    const n = isObject(v) ? Object.keys(v).length : 0;
    return `${n} item${n === 1 ? "" : "s"}`;
  } catch {
    return "Unreadable";
  }
}

/** What applying the file would change here, setting by setting and part by part. Equal values are left out. */
export function planImport(
  current: { settings: Partial<DashboardSettings>; local: Record<string, string | null | undefined> },
  incoming: CheckedBackup,
): Change[] {
  const changes: Change[] = [];
  for (const [key, to] of Object.entries(incoming.settings) as [keyof DashboardSettings, unknown][]) {
    const from = current.settings[key];
    if (JSON.stringify(from) === JSON.stringify(to)) continue;
    changes.push({ id: key, label: settingLabel(key), from: settingValue(key, from), to: settingValue(key, to) });
  }
  for (const part of LOCAL_PARTS) {
    const to = incoming.local[part.key];
    if (to === undefined || to === current.local[part.key]) continue;
    changes.push({ id: part.key, label: part.label, from: describeLocal(part.kind, current.local[part.key]), to: describeLocal(part.kind, to) });
  }
  return changes;
}

/** The settings to save: the file's on top of what's here, so nothing the file leaves out is lost. */
export function mergedSettings(current: Partial<DashboardSettings>, incoming: CheckedBackup): Partial<DashboardSettings> {
  return { ...current, ...incoming.settings };
}
