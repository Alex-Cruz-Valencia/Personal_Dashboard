import { describe, expect, it } from "vitest";
import { ago, buildConnections, cleanOff, CONNECTION_KEYS, connectionsHealth, issueConnection, mcpStatus, versionInfo, type ConnectionKey } from "./connections";
import type { SourceIssue } from "./source-issues";

const all = (v: boolean) => Object.fromEntries(CONNECTION_KEYS.map((k) => [k, v])) as Record<ConnectionKey, boolean>;
const issue = (over: Partial<SourceIssue>): SourceIssue => ({ service: "google", kind: "error", what: "Today's calendar", reason: "Google answered 500", ...over });

describe("cleanOff", () => {
  it("keeps known keys once, in a fixed order", () => {
    expect(cleanOff(["gmail", "nope", "todoist", "gmail"])).toEqual(["todoist", "gmail"]);
    expect(cleanOff("todoist")).toEqual([]);
  });
});

describe("issueConnection", () => {
  it("splits Google into calendar and mail, and Composio by channel", () => {
    expect(issueConnection(issue({ what: "Today's calendar" }))).toBe("calendar");
    expect(issueConnection(issue({ what: "Week ahead events" }))).toBe("calendar");
    expect(issueConnection(issue({ what: "Emails" }))).toBe("gmail");
    expect(issueConnection(issue({ what: "Waiting on others" }))).toBe("gmail");
    expect(issueConnection(issue({ what: "Clarify (to-do emails)" }))).toBe("gmail");
    expect(issueConnection(issue({ service: "composio", what: "School calendar" }))).toBe("schoolCalendar");
    expect(issueConnection(issue({ service: "composio", what: "Slack messages" }))).toBe("slack");
    expect(issueConnection(issue({ service: "store", what: "Conflicts marked fine" }))).toBe("storage");
    expect(issueConnection(issue({ service: "ical", what: "Calendar link 2" }))).toBe("ical");
  });
});

describe("buildConnections", () => {
  it("names each state: missing, off, problem, working, and AI as ready", () => {
    const configured = { ...all(true), slack: false };
    const list = buildConnections({ configured, off: ["weather"], issues: [issue({ what: "Emails", kind: "auth", reason: "expired", fix: { text: "Reconnect Google." } })] });
    const by = Object.fromEntries(list.map((c) => [c.key, c]));
    expect(by.slack.state).toBe("missing");
    expect(by.weather.state).toBe("off");
    expect(by.gmail).toMatchObject({ state: "problem", detail: "Emails: expired", fix: { text: "Reconnect Google." } });
    expect(by.calendar.state).toBe("working");
    expect(by.ai.state).toBe("ready");
  });

  it("doesn't call a turned-off source a problem", () => {
    const list = buildConnections({ configured: all(true), off: ["gmail"], issues: [issue({ what: "Emails" })] });
    expect(list.find((c) => c.key === "gmail")?.state).toBe("off");
  });
});

describe("connectionsHealth", () => {
  it("is bad for refused credentials, warn for other failures, ok otherwise", () => {
    const auth = [issue({ kind: "auth" })];
    expect(connectionsHealth(buildConnections({ configured: all(true), off: [], issues: auth }), auth)).toBe("bad");
    const slow = [issue({ kind: "unavailable" })];
    expect(connectionsHealth(buildConnections({ configured: all(true), off: [], issues: slow }), slow)).toBe("warn");
    expect(connectionsHealth(buildConnections({ configured: all(true), off: [], issues: [] }), [])).toBe("ok");
    const store = [issue({ service: "store" })];
    expect(connectionsHealth(buildConnections({ configured: all(true), off: [], issues: store }), store)).toBe("warn");
  });
});

describe("mcpStatus", () => {
  const now = 1_000_000_000;
  it("is off without a token, local-only on Vercel without the remote switch", () => {
    expect(mcpStatus({ token: false, remote: true, onVercel: false, writes: true, last: null, now }).state).toBe("off");
    expect(mcpStatus({ token: false, remote: true, onVercel: false, writes: true, last: null, now }).chat).toBeNull();
    expect(mcpStatus({ token: true, remote: false, onVercel: true, writes: false, last: null, now }).state).toBe("local-only");
  });
  it("says when and which tool it was last used for", () => {
    const s = mcpStatus({ token: true, remote: false, onVercel: false, writes: true, last: { at: now - 4 * 60_000, tool: "get_focus" }, now });
    expect(s.detail).toBe("On, task writes on, last used 4 min ago (get_focus)");
    expect(mcpStatus({ token: true, remote: true, onVercel: true, writes: false, last: null, now }).detail).toBe("On, read-only, not used yet");
  });
  it("tells Claude chat's calls from Claude Code's, and says when chat was connected", () => {
    const last = { at: now - 2 * 60_000, tool: "get_today", via: "chat" as const };
    const s = mcpStatus({ token: true, remote: false, onVercel: false, writes: false, last, now, chat: { configured: true, since: now - 3 * 86_400_000 } });
    expect(s.chat).toMatchObject({ state: "connected", detail: "Connected 3 days ago, read-only, last used 2 min ago (get_today)" });
    expect(s.detail).toBe("On, read-only, not used yet");
    expect(mcpStatus({ token: false, remote: false, onVercel: true, writes: false, last: null, now, chat: { configured: true, since: null } }).chat?.state).toBe("waiting");
  });
  it("counts the read-only token as on, and never lets it carry writes", () => {
    expect(mcpStatus({ token: false, readToken: true, remote: false, onVercel: false, writes: true, last: null, now })).toMatchObject({ state: "on", writes: false, detail: "On, read-only, not used yet" });
    const last = { at: now - 60_000, tool: "get_today", via: "read" as const };
    expect(mcpStatus({ token: true, readToken: true, remote: false, onVercel: false, writes: true, last, now }).detail).toBe("On, task writes on (main token only; the read token reads), last used 1 min ago (get_today)");
  });
  it("reads time short", () => {
    expect(ago(now, now)).toBe("just now");
    expect(ago(now - 3 * 3_600_000, now)).toBe("3 h ago");
    expect(ago(now - 3 * 86_400_000, now)).toBe("3 days ago");
  });
});

describe("versionInfo", () => {
  it("is local without Vercel's commit, and links the commit when deployed", () => {
    expect(versionInfo({}).env).toBe("local");
    expect(
      versionInfo({ VERCEL_GIT_COMMIT_SHA: "82dd89fb5fff82b0", VERCEL_ENV: "production", VERCEL_GIT_REPO_OWNER: "o", VERCEL_GIT_REPO_SLUG: "r", VERCEL_GIT_COMMIT_MESSAGE: "Clarify asks (#104)\n\nbody" }),
    ).toEqual({ app: null, commit: "82dd89f", env: "production", message: "Clarify asks (#104)", url: "https://github.com/o/r/commit/82dd89fb5fff82b0" });
  });

  it("carries the release version when given, deployed or not", () => {
    expect(versionInfo({}, "0.1.0")).toMatchObject({ app: "0.1.0", commit: null });
    expect(versionInfo({ VERCEL_GIT_COMMIT_SHA: "82dd89fb5fff82b0" }, "0.1.0")).toMatchObject({ app: "0.1.0", commit: "82dd89f" });
  });
});
