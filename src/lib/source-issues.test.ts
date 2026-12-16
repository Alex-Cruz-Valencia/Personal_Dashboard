import { describe, expect, it } from "vitest";
import { classifyError, groupIssues, logLine, statusOf } from "./source-issues";

describe("statusOf", () => {
  it("reads the status from each client's error wording", () => {
    expect(statusOf("Todoist /tasks/filter responded 401")).toBe(401);
    expect(statusOf("The AI service answered 503.")).toBe(503);
    expect(statusOf("Every discovered calendar failed")).toBeNull();
  });
});

describe("classifyError", () => {
  it("names a rejected Todoist token and links to where a new one is made", () => {
    const i = classifyError("todoist", "Today's tasks", new Error("Todoist /tasks/filter responded 401"));
    expect(i.kind).toBe("auth");
    expect(i.reason).toBe("Todoist rejected the API token (401)");
    expect(i.fix?.text).toMatch(/TODOIST_API_TOKEN/);
    expect(i.fix?.href).toMatch(/todoist\.com/);
  });

  it("turns a dead Google connection into a reconnect", () => {
    const err = Object.assign(new Error("invalid_grant"), { name: "GoogleAuthError" });
    const i = classifyError("google", "Emails", err);
    expect(i.kind).toBe("auth");
    expect(i.fix?.href).toBe("/api/auth/google?return=settings");
    expect(i.reason).toMatch(/Testing-mode sign-ins last 7 days/);
    expect(i.fix?.guide).toMatch(/#76-stop-the-weekly-sign-in$/);
  });

  it("names a Google API that isn't enabled instead of asking to reconnect", () => {
    const err = Object.assign(new Error("Google API not enabled: gmail.googleapis.com"), { name: "GoogleApiDisabledError" });
    const i = classifyError("google", "Emails", err);
    expect(i.reason).toMatch(/isn't turned on/);
    expect(i.fix?.text).toMatch(/APIs & Services → Library/);
    expect(i.fix?.href).toMatch(/SETUP\.md#7-google-calendar-and-gmail$/);
  });

  it("a refused app credential names the exact fix, not Google's text", () => {
    const i = classifyError("google", "Emails", new Error("Google token endpoint: invalid_client The OAuth client was not found."));
    expect(i.reason).toBe("Google didn't accept the app's client ID or secret (invalid_client)");
    expect(i.fix?.text).toMatch(/GOOGLE_CLIENT_SECRET/);
  });

  it("quiet answers never carry the raw error text", () => {
    const err = new Error("secret-looking body {token: abc}");
    expect(classifyError("todoist", "Test", err).reason).toMatch(/secret-looking/);
    expect(classifyError("todoist", "Test", err, { quiet: true }).reason).toBe("Todoist failed");
  });

  it("tells outages, rate limits and timeouts apart from auth", () => {
    expect(classifyError("todoist", "x", new Error("Todoist responded 502")).kind).toBe("unavailable");
    expect(classifyError("todoist", "x", new Error("Todoist responded 429")).kind).toBe("rate_limited");
    const timeout = Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    expect(classifyError("weather", "Weather", timeout).reason).toBe("The weather service didn't answer in time");
    expect(classifyError("google", "x", new TypeError("fetch failed")).reason).toBe("Couldn't reach Google");
  });

  it("still reports an unknown failure, with its message", () => {
    const i = classifyError("google", "Today's calendar", new Error("Every discovered calendar failed"));
    expect(i.kind).toBe("error");
    expect(i.reason).toContain("Every discovered calendar failed");
  });
});

describe("groupIssues", () => {
  it("lists everything one cause took out on one line, refused credentials first", () => {
    const outage = classifyError("google", "Waiting on others", new Error("Gmail responded 503"));
    const token = (what: string) => classifyError("todoist", what, new Error("Todoist responded 401"));
    const groups = groupIssues([outage, token("Today's tasks"), token("Week ahead tasks"), token("Today's tasks")]);
    expect(groups).toHaveLength(2);
    expect(groups[0].service).toBe("todoist");
    expect(groups[0].whats).toEqual(["Today's tasks", "Week ahead tasks"]);
  });
});

describe("logLine", () => {
  it("says the service, the missing piece and the cause", () => {
    const i = classifyError("todoist", "Today's tasks", new Error("Todoist responded 401"));
    expect(logLine(i)).toBe("[dashboard] todoist · Today's tasks: Todoist rejected the API token (401)");
  });
});

describe("Notion", () => {
  it("reads a 404 as a database that isn't shared with the integration", () => {
    const i = classifyError("notion", "Notes in the Notion in-tray", new Error("Notion POST /data_sources responded 404"));
    expect(i).toMatchObject({ kind: "auth", reason: expect.stringContaining("isn't shared") });
    expect(i.fix?.href).toContain("notion.so");
  });
  it("names the token on a 401", () => {
    expect(classifyError("notion", "x", new Error("Notion GET /pages responded 401")).reason).toBe("Notion rejected the API token (401)");
  });
});

describe("calendar link", () => {
  it("reads a 404 as a reset secret address, and never needs the address to say so", () => {
    const i = classifyError("ical", "Calendar link", new Error("The calendar link answered 404"));
    expect(i).toMatchObject({ kind: "auth", what: "Calendar link" });
    expect(i.reason).toMatch(/reset/);
    expect(i.fix?.text).toMatch(/ICAL_URLS/);
  });
  it("tells a timeout and an outage apart", () => {
    const t = new Error("The calendar link timed out");
    t.name = "TimeoutError";
    expect(classifyError("ical", "Calendar link", t).kind).toBe("unavailable");
    expect(classifyError("ical", "Calendar link", new Error("The calendar link answered 503")).kind).toBe("unavailable");
    expect(classifyError("ical", "Calendar link", new Error("The calendar link fetch failed")).kind).toBe("unavailable");
  });
});
