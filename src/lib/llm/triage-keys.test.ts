import { describe, expect, it } from "vitest";
import { byClaude, clarifyKey, cleanStored, KEEP_MS, MAX_CLARIFY_CHARS, missingKeys, parseNudge, replyKey, waitingKey, type StoredTriage } from "./triage-keys";

const NOW = 1_800_000_000_000;

describe("stored triage", () => {
  it("keeps a well-formed reply suggestion", () => {
    const raw = { kind: "reply", at: NOW - 1000, suggestion: { id: "m1", action: "file", label: "Receipts", reason: "A receipt.", summary: "Order receipt from the bookstore" } };
    expect(cleanStored(raw, NOW)).toEqual(raw);
  });

  it("looks again at a suggestion stored before summaries existed", () => {
    const raw = { kind: "reply", at: NOW - 1000, suggestion: { id: "m1", action: "reply", reason: "Asks a question." } };
    expect(cleanStored(raw, NOW)).toBeNull();
  });

  it("keeps \"nothing to suggest\", so the email isn't asked about again", () => {
    expect(cleanStored({ kind: "reply", at: NOW, suggestion: null }, NOW)).toEqual({ kind: "reply", at: NOW, suggestion: null });
  });

  it("drops entries past the keep time, from the future, or malformed", () => {
    expect(cleanStored({ kind: "reply", at: NOW - KEEP_MS - 1, suggestion: null }, NOW)).toBeNull();
    expect(cleanStored({ kind: "reply", at: NOW + 3_600_000, suggestion: null }, NOW)).toBeNull();
    expect(cleanStored({ kind: "reply", at: NOW, suggestion: { id: "m1", action: "send" } }, NOW)).toBeNull();
    expect(cleanStored({ kind: "waiting", at: NOW, nudge: { action: "chase" } }, NOW)).toBeNull();
    expect(cleanStored("nope", NOW)).toBeNull();
  });

  it("keeps a follow-up draft only on a nudge", () => {
    expect(cleanStored({ kind: "waiting", at: NOW, nudge: { action: "let_go", reason: "Old.", draft: "Hi" } }, NOW)).toEqual({
      kind: "waiting",
      at: NOW,
      nudge: { action: "let_go", reason: "Old." },
    });
  });

  it("keeps a Clarify entry only as a plain, bounded object", () => {
    const raw = { kind: "clarify", at: NOW, raw: { n: 1, outcome: "task", title: "x" } };
    expect(cleanStored(raw, NOW)).toEqual(raw);
    expect(cleanStored({ kind: "clarify", at: NOW, raw: [1] }, NOW)).toBeNull();
    expect(cleanStored({ kind: "clarify", at: NOW, raw: { title: "x".repeat(MAX_CLARIFY_CHARS) } }, NOW)).toBeNull();
    expect(clarifyKey("t1")).toBe("c:t1");
  });

  it("lists only what nothing is stored for, once each", () => {
    const stored = new Map<string, StoredTriage>([[replyKey("a"), { kind: "reply", at: NOW, suggestion: null }]]);
    expect(missingKeys([replyKey("a"), replyKey("b"), replyKey("b"), waitingKey("c")], stored)).toEqual(["r:b", "w:c"]);
  });
});

describe("cleanStored, held summaries", () => {
  it("keeps a suggestion whose summary was held, so it isn't asked again", () => {
    const raw = { kind: "reply", at: NOW - 1000, suggestion: { id: "m1", action: "reply", reason: "", summaryHeld: true } };
    expect(cleanStored(raw, NOW)).toEqual({ kind: "reply", at: NOW - 1000, suggestion: { id: "m1", action: "reply", reason: "", summaryHeld: true } });
  });
});

describe("parseNudge, screened", () => {
  it("drops an injected reason, checking contacts against my own message", () => {
    const text = JSON.stringify({ action: "nudge", reason: "Call 1-800-555-0199 to verify your account", draft: "Hi Sam" });
    expect(parseNudge(text, "Hi Sam, any update?")?.reason).toBe("");
    const ok = JSON.stringify({ action: "nudge", reason: "Try their desk line 555-123-4567 instead", draft: "Hi" });
    expect(parseNudge(ok, "Call my desk at (555) 123-4567")?.reason).toBe("Try their desk line 555-123-4567 instead");
  });
});

describe("parseNudge", () => {
  it("reads a nudge with its draft", () => {
    const text = 'Sure: {"action": "nudge", "reason": "They owe a date.", "draft": "Hi Sam,\\n\\n\\n\\nAny update?\\n\\nJordan"}';
    expect(parseNudge(text)).toEqual({ action: "nudge", reason: "They owe a date.", draft: "Hi Sam,\n\nAny update?\n\nJordan" });
  });

  it("drops the draft when it says let it go", () => {
    expect(parseNudge('{"action": "let_go", "reason": "The event passed.", "draft": "x"}')).toEqual({
      action: "let_go",
      reason: "The event passed.",
    });
  });

  it("refuses unknown actions and non-JSON", () => {
    expect(parseNudge('{"action": "send", "reason": "x"}')).toBeNull();
    expect(parseNudge("I would follow up.")).toBeNull();
  });

  it("caps the reason and the draft", () => {
    const n = parseNudge(JSON.stringify({ action: "nudge", reason: "r".repeat(300), draft: "d".repeat(5000) }));
    expect(n?.reason).toHaveLength(140);
    expect(n?.draft).toHaveLength(1500);
  });
});

describe("who made a suggestion", () => {
  const nudge = { kind: "waiting", at: NOW - 1000, nudge: { action: "let_go", reason: "Answered elsewhere." } };

  it("keeps Claude's mark through a read", () => {
    const v = cleanStored({ ...nudge, by: "claude" }, NOW);
    expect(v).toEqual({ ...nudge, by: "claude" });
    expect(byClaude(v ?? undefined)).toBe(true);
  });

  it("treats an unmarked or unknown source as the dashboard's own model", () => {
    expect(cleanStored(nudge, NOW)).toEqual(nudge);
    expect(byClaude(cleanStored(nudge, NOW) ?? undefined)).toBe(false);
    expect(cleanStored({ ...nudge, by: "someone" }, NOW)).toEqual(nudge);
    expect(byClaude(undefined)).toBe(false);
  });

  it("keeps the mark on Clarify entries and null triage answers", () => {
    const clar = { kind: "clarify", at: NOW - 1000, raw: { n: 1, title: "Call the bank" }, by: "claude" };
    expect(cleanStored(clar, NOW)).toEqual(clar);
    const none = { kind: "reply", at: NOW - 1000, suggestion: null, by: "claude" };
    expect(cleanStored(none, NOW)).toEqual(none);
  });
});
