import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/config", () => ({
  config: { todoist: { token: "test-token", filter: "(today | overdue)" } },
}));

import { getTasks, getWeekTasks } from "./todoist";

const empty = () => new Response(JSON.stringify({ results: [], next_cursor: null }), { status: 200 });

afterEach(() => vi.unstubAllGlobals());

describe("Todoist task reads", () => {
  it("never use Next's data cache, so a failed refresh can't serve an old list", async () => {
    const fetchMock = vi.fn(async () => empty());
    vi.stubGlobal("fetch", fetchMock);
    await getTasks("2026-11-28", "America/New_York");
    await getWeekTasks("America/New_York");
    expect(fetchMock).toHaveBeenCalled();
    for (const [, init] of fetchMock.mock.calls as unknown as [string, RequestInit & { next?: unknown }][]) {
      expect(init.cache).toBe("no-store");
      expect(init.next).toBeUndefined();
    }
  });

  it("throws on a rejected token instead of returning tasks", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    await expect(getTasks("2026-11-28", "America/New_York")).rejects.toThrow(/401/);
  });
});
