import type { ClarifyItem } from "@/lib/types";

/**
 * The Notion in-tray, pure: which calls the dashboard may make, how the in-tray's schema and pages
 * read, and the page updates Clarify sends. No server imports, so it is tested directly; the
 * fetches live in `client.ts` and `data.ts`.
 *
 * The in-tray is a database (the Notes database, in practice) whose status property has an
 * "Inbox" option: a note waits there until it's sorted. The names are read from the schema, not
 * assumed, so a renamed property still works.
 */

/** A Notion id, with or without dashes. */
export const validNotionId = (id: string) => /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(id);
export const sameNotionId = (a: string | null | undefined, b: string | null | undefined) =>
  Boolean(a && b) && (a as string).replace(/-/g, "").toLowerCase() === (b as string).replace(/-/g, "").toLowerCase();

/* ---------- What may be called ---------- */

const ID = "[0-9a-fA-F-]{32,36}";
const ALLOWED: { method: "GET" | "POST" | "PATCH"; path: RegExp }[] = [
  { method: "GET", path: new RegExp(`^/data_sources/${ID}$`) },
  { method: "POST", path: new RegExp(`^/data_sources/${ID}/query$`) },
  { method: "GET", path: new RegExp(`^/pages/${ID}$`) },
  { method: "PATCH", path: new RegExp(`^/pages/${ID}$`) },
  { method: "GET", path: new RegExp(`^/blocks/${ID}/children(\\?page_size=\\d{1,3})?$`) },
];
/** A page update may only change properties or move it to and from the trash: never its content, parent or icon. */
const PATCH_KEYS = new Set(["properties", "in_trash"]);

/**
 * Throws unless this call is one the in-tray needs: read the database and its pages, update a
 * page's properties, or trash one (which Notion keeps for 30 days and undo brings back). Nothing
 * creates, moves or deletes pages, and nothing edits what's written in them.
 */
export function assertNotionAllowed(method: string, path: string, body?: unknown): void {
  if (!ALLOWED.some((a) => a.method === method && a.path.test(path))) throw new Error(`Notion call not allowed: ${method} ${path.split("/")[1] ?? path}`);
  if (method === "PATCH") {
    const keys = body && typeof body === "object" ? Object.keys(body) : [];
    if (!keys.length || keys.some((k) => !PATCH_KEYS.has(k))) throw new Error("Notion page update not allowed");
  }
}

/* ---------- The in-tray's schema ---------- */

export interface NoteSchema {
  titleProp: string;
  statusProp: string;
  /** The status a note has while it waits ("Inbox"), and the one that clears it ("Sorted"). */
  inbox: string;
  sorted: string;
  /** "Type": a select of what kind of note it is; null when the database has none. */
  typeProp: string | null;
  types: string[];
  /** "Project": a relation to the projects database; null when there's none. */
  projectProp: string | null;
  projectSource: string | null;
}

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" ? (v as Raw) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

function props(raw: unknown): [string, Raw][] {
  return Object.entries(obj(obj(raw).properties)).map(([name, p]) => [name, obj(p)]);
}

/** Status options by group: "To-do", "In progress", "Complete". */
function statusGroups(p: Raw): { names: string[]; group: (name: string) => string } {
  const status = obj(p.status);
  const options = arr(status.options).map(obj);
  const byId = new Map(options.map((o) => [str(o.id), str(o.name)]));
  const groupOf = new Map<string, string>();
  for (const g of arr(status.groups).map(obj)) for (const id of arr(g.option_ids)) groupOf.set(byId.get(str(id)) ?? "", str(g.name).toLowerCase());
  return { names: options.map((o) => str(o.name)).filter(Boolean), group: (name) => groupOf.get(name) ?? "" };
}

const named = (entries: [string, Raw][], type: string, name: string) =>
  entries.find(([n, p]) => p.type === type && n.trim().toLowerCase() === name) ?? entries.find(([, p]) => p.type === type);

/** The data source's schema → the in-tray's names. Throws when it has no title or no "Inbox"-style status. */
export function readNoteSchema(raw: unknown): NoteSchema {
  const entries = props(raw);
  const title = entries.find(([, p]) => p.type === "title");
  const status = named(entries, "status", "status");
  if (!title || !status) throw new Error("The in-tray database needs a title and a Status property");
  const { names, group } = statusGroups(status[1]);
  const inbox = names.find((n) => n.toLowerCase() === "inbox") ?? names.find((n) => group(n) === "to-do");
  const sorted = names.find((n) => n.toLowerCase() === "sorted") ?? names.find((n) => group(n) === "complete");
  if (!inbox || !sorted) throw new Error("The in-tray's Status needs an Inbox option and a finished one, like Sorted");
  const type = entries.find(([n, p]) => p.type === "select" && n.trim().toLowerCase() === "type");
  const project = named(entries, "relation", "project");
  return {
    titleProp: title[0],
    statusProp: status[0],
    inbox,
    sorted,
    typeProp: type?.[0] ?? null,
    types: type ? arr(obj(type[1].select).options).map((o) => str(obj(o).name)).filter(Boolean) : [],
    projectProp: project?.[0] ?? null,
    projectSource: project ? str(obj(project[1].relation).data_source_id) || null : null,
  };
}

/** The query that lists what's waiting: in the Inbox status, oldest first. */
export const inTrayQuery = (schema: NoteSchema, cursor?: string) => ({
  filter: { property: schema.statusProp, status: { equals: schema.inbox } },
  sorts: [{ timestamp: "created_time", direction: "ascending" }],
  page_size: 100,
  ...(cursor ? { start_cursor: cursor } : {}),
});

const plainText = (rich: unknown) =>
  arr(rich)
    .map((t) => str(obj(t).plain_text))
    .join("");

/** One page of the in-tray → a Clarify item. The note's text is read separately, when it's opened. */
export function noteItem(page: unknown, schema: NoteSchema): ClarifyItem | null {
  const p = obj(page);
  const id = str(p.id);
  if (!validNotionId(id) || p.in_trash === true || p.archived === true) return null;
  const properties = obj(p.properties);
  const title = plainText(obj(properties[schema.titleProp]).title).replace(/\s+/g, " ").trim();
  const type = schema.typeProp ? str(obj(obj(properties[schema.typeProp]).select).name) : "";
  const projects = schema.projectProp ? arr(obj(properties[schema.projectProp]).relation).map((r) => str(obj(r).id)).filter(validNotionId) : [];
  const created = Date.parse(str(p.created_time));
  return {
    kind: "note",
    id,
    title: title || "Untitled note",
    addedAt: Number.isFinite(created) ? created : Date.now(),
    url: /^https:\/\/(www\.)?notion\.so\//.test(str(p.url)) ? str(p.url) : `https://www.notion.so/${id.replace(/-/g, "")}`,
    ...(type ? { noteType: type } : {}),
    ...(projects.length ? { noteProjects: projects.slice(0, 10) } : {}),
  };
}

export function noteItems(query: unknown, schema: NoteSchema): ClarifyItem[] {
  return arr(obj(query).results).flatMap((page) => noteItem(page, schema) ?? []);
}

/** True when this page lives in the in-tray database; only those are updated. */
export function inDataSource(page: unknown, sourceId: string): boolean {
  const parent = obj(obj(page).parent);
  return sameNotionId(str(parent.data_source_id), sourceId);
}

const BLOCK_PREFIX: Record<string, string> = {
  bulleted_list_item: "- ",
  numbered_list_item: "- ",
  quote: "> ",
  heading_1: "",
  heading_2: "",
  heading_3: "",
  paragraph: "",
  callout: "",
  toggle: "",
  code: "",
};

/** A page's top-level blocks → its text, line by line, clipped. Images, embeds and the like are left out. */
export function blocksText(raw: unknown, max = 4_000): string {
  const lines: string[] = [];
  for (const b of arr(obj(raw).results).map(obj)) {
    const type = str(b.type);
    const body = obj(b[type]);
    if (type === "to_do") lines.push(`${body.checked === true ? "[x]" : "[ ]"} ${plainText(body.rich_text)}`);
    else if (type in BLOCK_PREFIX) lines.push(`${BLOCK_PREFIX[type]}${plainText(body.rich_text)}`);
    else if (type === "divider") lines.push("");
  }
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

/* ---------- The projects a note can be filed under ---------- */

export interface NoteProject {
  id: string;
  name: string;
}

/** The projects database → its open projects (any status that isn't in the Complete group), by name. */
export function openProjects(schemaRaw: unknown, query: unknown): NoteProject[] {
  const entries = props(schemaRaw);
  const title = entries.find(([, p]) => p.type === "title")?.[0];
  const status = named(entries, "status", "status");
  const closed = status ? new Set(statusGroups(status[1]).names.filter((n) => statusGroups(status[1]).group(n) === "complete")) : new Set<string>();
  if (!title) return [];
  const out: NoteProject[] = [];
  for (const page of arr(obj(query).results).map(obj)) {
    const id = str(page.id);
    if (!validNotionId(id) || page.in_trash === true || page.archived === true) continue;
    const properties = obj(page.properties);
    const name = plainText(obj(properties[title]).title).replace(/\s+/g, " ").trim();
    const state = status ? str(obj(obj(properties[status[0]]).status).name) : "";
    if (name && !closed.has(state)) out.push({ id, name: name.slice(0, 80) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/* ---------- The updates Clarify sends ---------- */

/** Out of the in-tray: Sorted, plus a type and project when the note is being kept. */
export function sortPatch(schema: NoteSchema, keep: { type?: string | null; projectId?: string | null } = {}) {
  const properties: Raw = { [schema.statusProp]: { status: { name: schema.sorted } } };
  if (keep.type && schema.typeProp) properties[schema.typeProp] = { select: { name: keep.type } };
  if (keep.projectId && schema.projectProp) properties[schema.projectProp] = { relation: [{ id: keep.projectId }] };
  return { properties };
}

/** Back into the in-tray, with the type and projects it had before, for undo. */
export function restorePatch(schema: NoteSchema, before: { type?: string | null; projectIds?: string[] } = {}) {
  const properties: Raw = { [schema.statusProp]: { status: { name: schema.inbox } } };
  if (schema.typeProp) properties[schema.typeProp] = { select: before.type ? { name: before.type } : null };
  if (schema.projectProp) properties[schema.projectProp] = { relation: (before.projectIds ?? []).map((id) => ({ id })) };
  return { properties };
}
