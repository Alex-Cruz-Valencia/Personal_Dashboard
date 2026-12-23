/**
 * The Notion in-tray for Clarify: what's waiting, one note's text, the types and projects a note
 * can be filed under, and the updates that take a note out of the in-tray (or back, for undo).
 * Notes themselves are never stored by the dashboard; only the schema and project names are
 * remembered, briefly, in memory.
 */

import "server-only";
import { config } from "@/lib/config";
import type { ClarifyItem } from "@/lib/types";
import { notion } from "./client";
import { blocksText, inDataSource, inTrayQuery, noteItem, noteItems, openProjects, readNoteSchema, restorePatch, sortPatch, validNotionId, type NoteProject, type NoteSchema } from "./parse";

const SCHEMA_MS = 60 * 60_000;
const PROJECTS_MS = 5 * 60_000;
/** More than this many waiting notes is a backlog to sort in Notion itself, not here. */
const MAX_PAGES = 2;

let schemaCache: { at: number; source: string; schema: NoteSchema } | null = null;
let projectsCache: { at: number; projects: NoteProject[] } | null = null;

function source(): string {
  const id = config.notion.intraySource;
  if (!id || !validNotionId(id)) throw new Error("Notion's in-tray isn't configured (NOTION_INTRAY_SOURCE)");
  return id;
}

export async function getNoteSchema(): Promise<NoteSchema> {
  const id = source();
  if (schemaCache && schemaCache.source === id && Date.now() - schemaCache.at < SCHEMA_MS) return schemaCache.schema;
  const schema = readNoteSchema(await notion("GET", `/data_sources/${id}`));
  schemaCache = { at: Date.now(), source: id, schema };
  return schema;
}

/** Every note still in the in-tray, oldest first. */
export async function getInTray(): Promise<ClarifyItem[]> {
  const schema = await getNoteSchema();
  const items: ClarifyItem[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await notion<{ results: unknown[]; has_more?: boolean; next_cursor?: string | null }>("POST", `/data_sources/${source()}/query`, inTrayQuery(schema, cursor));
    items.push(...noteItems(page, schema));
    if (!page.has_more || !page.next_cursor) break;
    cursor = page.next_cursor;
  }
  return items;
}

let countCache: { at: number; n: number } | null = null;
const COUNT_MS = 5 * 60_000;

/**
 * How many notes wait in the in-tray, for the Clarify link's count. The page refreshes every
 * minute, so it's held in RAM for five; sorting a note in Clarify forgets it (`forgetInTrayCount`).
 */
export async function countInTray(): Promise<number> {
  if (countCache && Date.now() - countCache.at < COUNT_MS) return countCache.n;
  const n = (await getInTray()).length;
  countCache = { at: Date.now(), n };
  return n;
}
export const forgetInTrayCount = () => {
  countCache = null;
};

/** A page, only if it's in the in-tray database: an id from the browser can't reach anything else. */
async function inTrayPage(id: string): Promise<unknown> {
  if (!validNotionId(id)) throw new Error("Bad note id");
  const page = await notion("GET", `/pages/${id}`);
  if (!inDataSource(page, source())) throw new Error("That page isn't in the in-tray");
  return page;
}

/** One note as Clarify shows it, with its text, read fresh. */
export async function getNote(id: string): Promise<{ item: ClarifyItem; body: string }> {
  const [page, schema] = await Promise.all([inTrayPage(id), getNoteSchema()]);
  const item = noteItem(page, schema);
  if (!item) throw new Error("That note is in the trash");
  const body = blocksText(await notion("GET", `/blocks/${id}/children?page_size=100`));
  return { item, body };
}

/** The open projects a note can be filed under; empty when the in-tray has no project relation. */
export async function getNoteProjects(): Promise<NoteProject[]> {
  const schema = await getNoteSchema();
  if (!schema.projectSource || !validNotionId(schema.projectSource)) return [];
  if (projectsCache && Date.now() - projectsCache.at < PROJECTS_MS) return projectsCache.projects;
  const [shape, rows] = await Promise.all([
    notion("GET", `/data_sources/${schema.projectSource}`),
    notion("POST", `/data_sources/${schema.projectSource}/query`, { page_size: 100 }),
  ]);
  projectsCache = { at: Date.now(), projects: openProjects(shape, rows) };
  return projectsCache.projects;
}

/** What a note can be filed as: the in-tray's types and open projects. */
export async function getNoteChoices(): Promise<{ types: string[]; projects: NoteProject[] }> {
  const schema = await getNoteSchema();
  const projects = await getNoteProjects();
  return { types: schema.types, projects };
}

export type NoteAction =
  | { action: "sort"; type?: string | null; projectId?: string | null }
  | { action: "restore"; type?: string | null; projectIds?: string[] }
  | { action: "trash" }
  | { action: "untrash" };

/**
 * Take a note out of the in-tray (Sorted, with a type and project when it's kept), put it back
 * (undo), or move it to Notion's trash and back. The type and project must be ones the in-tray
 * offers; the page must be in the in-tray database.
 */
export async function setNote(id: string, change: NoteAction): Promise<void> {
  const schema = await getNoteSchema();
  // Notion still returns a trashed page, parent and all, so undoing a trash is checked the same way.
  await inTrayPage(id);
  forgetInTrayCount();

  if (change.action === "trash" || change.action === "untrash") {
    await notion("PATCH", `/pages/${id}`, { in_trash: change.action === "trash" });
    return;
  }
  const type = change.type ?? null;
  if (type && !schema.types.includes(type)) throw new Error("That isn't one of the in-tray's types");
  if (change.action === "sort") {
    const projectId = change.projectId ?? null;
    if (projectId && !(await getNoteProjects()).some((p) => p.id === projectId)) throw new Error("That isn't one of your Notion projects");
    await notion("PATCH", `/pages/${id}`, sortPatch(schema, { type, projectId }));
    return;
  }
  const projectIds = (change.projectIds ?? []).filter(validNotionId).slice(0, 10);
  await notion("PATCH", `/pages/${id}`, restorePatch(schema, { type, projectIds }));
}
