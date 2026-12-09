import { describe, expect, it } from "vitest";
import { assertNotionAllowed, blocksText, inDataSource, inTrayQuery, noteItems, openProjects, readNoteSchema, restorePatch, sameNotionId, sortPatch, validNotionId } from "./parse";

const ID = "42e123ee-61c8-8177-ade5-000b4e176007";
const PAGE = "42e123ee-61c8-8001-aaaa-000000000001";
const PROJ = "42e123ee-61c8-8001-bbbb-000000000002";

/** The Notes database as the API describes it. */
const notesSchema = {
  properties: {
    Name: { id: "title", type: "title", title: {} },
    Status: {
      type: "status",
      status: {
        options: [
          { id: "o1", name: "Inbox" },
          { id: "o2", name: "Sorted" },
        ],
        groups: [
          { name: "To-do", option_ids: ["o1"] },
          { name: "In progress", option_ids: [] },
          { name: "Complete", option_ids: ["o2"] },
        ],
      },
    },
    Type: { type: "select", select: { options: [{ name: "Idea" }, { name: "Reference" }] } },
    Project: { type: "relation", relation: { data_source_id: "42e123ee-61c8-81c4-b49b-000b1c7891a0" } },
    Created: { type: "created_time", created_time: {} },
  },
};

describe("assertNotionAllowed", () => {
  it("allows reading the in-tray and updating a page's properties or trash flag", () => {
    expect(() => assertNotionAllowed("GET", `/data_sources/${ID}`)).not.toThrow();
    expect(() => assertNotionAllowed("POST", `/data_sources/${ID}/query`, {})).not.toThrow();
    expect(() => assertNotionAllowed("GET", `/blocks/${PAGE}/children?page_size=100`)).not.toThrow();
    expect(() => assertNotionAllowed("PATCH", `/pages/${PAGE}`, { properties: {} })).not.toThrow();
    expect(() => assertNotionAllowed("PATCH", `/pages/${PAGE}`, { in_trash: true })).not.toThrow();
  });
  it("refuses creating, deleting, editing content, moving, and anything else", () => {
    expect(() => assertNotionAllowed("POST", "/pages", {})).toThrow();
    expect(() => assertNotionAllowed("DELETE", `/blocks/${PAGE}`)).toThrow();
    expect(() => assertNotionAllowed("PATCH", `/blocks/${PAGE}/children`, {})).toThrow();
    expect(() => assertNotionAllowed("PATCH", `/pages/${PAGE}`, { parent: { page_id: ID } })).toThrow();
    expect(() => assertNotionAllowed("PATCH", `/pages/${PAGE}`, { properties: {}, icon: null })).toThrow();
    expect(() => assertNotionAllowed("PATCH", `/pages/${PAGE}`, {})).toThrow();
    expect(() => assertNotionAllowed("POST", "/search", {})).toThrow();
    expect(() => assertNotionAllowed("GET", `/pages/../users`)).toThrow();
  });
});

describe("readNoteSchema", () => {
  it("reads the names from the schema", () => {
    expect(readNoteSchema(notesSchema)).toEqual({
      titleProp: "Name",
      statusProp: "Status",
      inbox: "Inbox",
      sorted: "Sorted",
      typeProp: "Type",
      types: ["Idea", "Reference"],
      projectProp: "Project",
      projectSource: "42e123ee-61c8-81c4-b49b-000b1c7891a0",
    });
  });
  it("falls back to the To-do and Complete groups when the options are named differently", () => {
    const renamed = structuredClone(notesSchema);
    renamed.properties.Status.status.options = [
      { id: "o1", name: "New" },
      { id: "o2", name: "Filed" },
    ];
    expect(readNoteSchema(renamed)).toMatchObject({ inbox: "New", sorted: "Filed" });
  });
  it("works without a type or project, and refuses a database with no status", () => {
    const bare = { properties: { Name: notesSchema.properties.Name, Status: notesSchema.properties.Status } };
    expect(readNoteSchema(bare)).toMatchObject({ typeProp: null, types: [], projectProp: null, projectSource: null });
    expect(() => readNoteSchema({ properties: { Name: notesSchema.properties.Name } })).toThrow();
  });
  it("asks for Inbox notes, oldest first", () => {
    expect(inTrayQuery(readNoteSchema(notesSchema), "c1")).toMatchObject({ filter: { property: "Status", status: { equals: "Inbox" } }, start_cursor: "c1" });
  });
});

describe("noteItems", () => {
  const schema = readNoteSchema(notesSchema);
  const page = (over: Record<string, unknown> = {}) => ({
    id: PAGE,
    created_time: "2026-12-01T10:00:00.000Z",
    url: "https://www.notion.so/onboarding-42e123ee61c88001aaaa000000000001",
    parent: { type: "data_source_id", data_source_id: ID },
    properties: {
      Name: { type: "title", title: [{ plain_text: "onboarding " }, { plain_text: "idea" }] },
      Type: { type: "select", select: { name: "Idea" } },
      Project: { type: "relation", relation: [{ id: PROJ }] },
    },
    ...over,
  });
  it("turns pages into note items with what undo needs", () => {
    expect(noteItems({ results: [page()] }, schema)).toEqual([
      {
        kind: "note",
        id: PAGE,
        title: "onboarding idea",
        addedAt: Date.parse("2026-12-01T10:00:00.000Z"),
        url: "https://www.notion.so/onboarding-42e123ee61c88001aaaa000000000001",
        noteType: "Idea",
        noteProjects: [PROJ],
      },
    ]);
  });
  it("names untitled notes, skips trashed pages and bad ids, and never links off Notion", () => {
    const items = noteItems(
      {
        results: [
          page({ properties: {}, url: "https://evil.example/x" }),
          page({ in_trash: true }),
          page({ id: "not-an-id" }),
        ],
      },
      schema,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: "Untitled note", url: "https://www.notion.so/42e123ee61c88001aaaa000000000001" });
    expect(items[0].noteType).toBeUndefined();
  });
  it("knows which pages are in the in-tray", () => {
    expect(inDataSource(page(), ID.replace(/-/g, ""))).toBe(true);
    expect(inDataSource(page({ parent: { type: "page_id", page_id: ID } }), ID)).toBe(false);
  });
});

describe("blocksText", () => {
  it("reads text blocks line by line and leaves the rest out", () => {
    const blocks = {
      results: [
        { type: "paragraph", paragraph: { rich_text: [{ plain_text: "What if" }] } },
        { type: "bulleted_list_item", bulleted_list_item: { rich_text: [{ plain_text: "show it first" }] } },
        { type: "to_do", to_do: { checked: true, rich_text: [{ plain_text: "ask Dana" }] } },
        { type: "image", image: {} },
      ],
    };
    expect(blocksText(blocks)).toBe("What if\n- show it first\n[x] ask Dana");
    expect(blocksText(blocks, 7)).toBe("What if");
    expect(blocksText(null)).toBe("");
  });
});

describe("openProjects", () => {
  const schema = {
    properties: {
      Name: { type: "title" },
      Status: { type: "status", status: { options: [{ id: "a", name: "Active" }, { id: "d", name: "Done" }], groups: [{ name: "Complete", option_ids: ["d"] }] } },
    },
  };
  const row = (id: string, name: string, status: string) => ({ id, properties: { Name: { title: [{ plain_text: name }] }, Status: { status: { name: status } } } });
  it("lists open projects by name, leaving out finished ones", () => {
    expect(openProjects(schema, { results: [row(PROJ, "Puente", "Active"), row(PAGE, "Old course", "Done"), row("x", "Bad", "Active")] })).toEqual([{ id: PROJ, name: "Puente" }]);
  });
});

describe("page updates", () => {
  const schema = readNoteSchema(notesSchema);
  it("sorts a note, with a type and project when it's kept", () => {
    expect(sortPatch(schema)).toEqual({ properties: { Status: { status: { name: "Sorted" } } } });
    expect(sortPatch(schema, { type: "Idea", projectId: PROJ }).properties).toEqual({
      Status: { status: { name: "Sorted" } },
      Type: { select: { name: "Idea" } },
      Project: { relation: [{ id: PROJ }] },
    });
  });
  it("puts it back as it was", () => {
    expect(restorePatch(schema).properties).toEqual({ Status: { status: { name: "Inbox" } }, Type: { select: null }, Project: { relation: [] } });
    expect(restorePatch(schema, { type: "Idea", projectIds: [PROJ] }).properties).toMatchObject({ Type: { select: { name: "Idea" } }, Project: { relation: [{ id: PROJ }] } });
  });
  it("checks ids", () => {
    expect(validNotionId(PAGE)).toBe(true);
    expect(validNotionId(PAGE.replace(/-/g, ""))).toBe(true);
    expect(validNotionId("../pages")).toBe(false);
    expect(sameNotionId(PAGE, PAGE.replace(/-/g, "").toUpperCase())).toBe(true);
    expect(sameNotionId(PAGE, null)).toBe(false);
  });
});
