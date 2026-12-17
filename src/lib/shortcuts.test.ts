import { describe, expect, it } from "vitest";
import { characterKeyAllowed, hintLine, isCharacterKey, isHelpKey, setCharacterKeys, messageKeyAction, plainKey, reviewKeyAction, SHORTCUTS, shortcutEntries, stepIndex } from "./shortcuts";

const div = { tagName: "DIV" };
const key = (k: string, extra: Record<string, boolean> = {}) => ({ key: k, ...extra });

describe("plainKey", () => {
  it("lowercases a bare letter and maps arrows to J / K", () => {
    expect(plainKey(key("T"), div)).toBe("t");
    expect(plainKey(key("ArrowDown"), div)).toBe("j");
    expect(plainKey(key("ArrowUp"), div)).toBe("k");
    expect(plainKey(key("Escape"), div)).toBe("Escape");
  });

  it("leaves ⌘K, ⌘Z, Ctrl and Alt keys alone", () => {
    expect(plainKey(key("k", { metaKey: true }), div)).toBeNull();
    expect(plainKey(key("z", { ctrlKey: true }), div)).toBeNull();
    expect(plainKey(key("a", { altKey: true }), div)).toBeNull();
  });

  it("is never a key typed in a field, or one already handled", () => {
    expect(plainKey(key("t"), { tagName: "INPUT" })).toBeNull();
    expect(plainKey(key("t"), { tagName: "TEXTAREA" })).toBeNull();
    expect(plainKey(key("t"), { tagName: "DIV", isContentEditable: true })).toBeNull();
    expect(plainKey(key("s", { defaultPrevented: true }), div)).toBeNull();
  });
});

describe("reviewKeyAction", () => {
  it("maps the shared vocabulary", () => {
    expect(reviewKeyAction("j", "night")).toBe("next");
    expect(reviewKeyAction("k", "night")).toBe("back");
    expect(reviewKeyAction("t", "night")).toBe("tomorrow");
    expect(reviewKeyAction("d", "morning")).toBe("done");
    expect(reviewKeyAction("x", "morning")).toBe("delete");
    expect(reviewKeyAction("Escape", "morning")).toBe("exit");
    expect(reviewKeyAction("q", "morning")).toBeNull(); // Quick Add's key stays free
  });

  it("offers Today only in the morning, where the button is", () => {
    expect(reviewKeyAction("n", "morning")).toBe("today");
    expect(reviewKeyAction("n", "night")).toBeNull();
  });
});

describe("messageKeyAction", () => {
  const mail = ["reply", "task", "archive", "later"] as const;
  const slack = ["reply", "task", "read", "later"] as const;

  it("A clears the row the channel's way", () => {
    expect(messageKeyAction("a", "work", mail)).toBe("archive");
    expect(messageKeyAction("a", "slack", slack)).toBe("read");
  });

  it("only offers what the row offers", () => {
    expect(messageKeyAction("t", "work", ["reply", "archive", "later"])).toBeNull();
    expect(messageKeyAction("t", "work", mail)).toBe("task");
  });

  it("moves and opens", () => {
    expect(messageKeyAction("j", "personal", mail)).toBe("next");
    expect(messageKeyAction("k", "personal", mail)).toBe("prev");
    expect(messageKeyAction("e", "personal", mail)).toBe("open");
    expect(messageKeyAction("Enter", "personal", mail)).toBeNull(); // the row's own button handles it
  });
});

describe("stepIndex", () => {
  it("starts at an end and stops at the edges", () => {
    expect(stepIndex(-1, 1, 3)).toBe(0);
    expect(stepIndex(-1, -1, 3)).toBe(2);
    expect(stepIndex(2, 1, 3)).toBe(2);
    expect(stepIndex(0, -1, 3)).toBe(0);
    expect(stepIndex(0, 1, 0)).toBe(-1);
  });
});

describe("isHelpKey", () => {
  it("is ? outside a field", () => {
    expect(isHelpKey({ key: "?", shiftKey: true }, div)).toBe(true);
    expect(isHelpKey({ key: "?" }, { tagName: "INPUT" })).toBe(false);
    expect(isHelpKey({ key: "?", metaKey: true }, div)).toBe(false);
  });
});

describe("the table", () => {
  it("lists every key the panels act on", () => {
    const review = SHORTCUTS.find((g) => g.scope === "review")!.items.flatMap((s) => s.keys.map((k) => k.toLowerCase()));
    for (const k of ["j", "k", "n", "t", "w", "p", "s", "d", "e", "x"]) {
      expect(review).toContain(k);
      expect(reviewKeyAction(k, "morning")).not.toBeNull();
    }
    const msgs = SHORTCUTS.find((g) => g.scope === "messages")!.items.flatMap((s) => s.keys.map((k) => k.toLowerCase()));
    for (const k of ["j", "k", "e", "r", "a", "t", "l"]) expect(msgs).toContain(k);
  });

  it("gives every shortcut a unique ⌘K entry", () => {
    const ids = shortcutEntries().map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(hintLine("review")).toContain("? all keys");
  });
});

describe("single-key shortcuts off switch (WCAG 2.1.4)", () => {
  const k = (key: string, mods: { metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean } = {}) => ({ key, ...mods });
  const field = { tagName: "DIV" };

  it("counts printable keys without ⌘/Ctrl/Alt as character keys", () => {
    for (const key of ["j", "Q", "?", "P", "1", "/"]) expect(isCharacterKey(k(key))).toBe(true);
    for (const key of ["Escape", "ArrowDown", "Enter", "Tab", " "]) expect(isCharacterKey(k(key))).toBe(false);
    expect(isCharacterKey(k("k", { metaKey: true }))).toBe(false);
    expect(isCharacterKey(k("z", { ctrlKey: true }))).toBe(false);
  });

  it("refuses only character keys while off", () => {
    expect(characterKeyAllowed(k("q"), false)).toBe(false);
    expect(characterKeyAllowed(k("P", { shiftKey: true }), false)).toBe(false);
    expect(characterKeyAllowed(k("Escape"), false)).toBe(true);
    expect(characterKeyAllowed(k("ArrowUp"), false)).toBe(true);
    expect(characterKeyAllowed(k("k", { metaKey: true }), false)).toBe(true);
    expect(characterKeyAllowed(k("q"), true)).toBe(true);
  });

  it("turns off panel letters and ? but keeps arrows and Esc", () => {
    setCharacterKeys(false);
    try {
      expect(plainKey(k("j"), field)).toBeNull();
      expect(plainKey(k("ArrowDown"), field)).toBe("j");
      expect(plainKey(k("Escape"), field)).toBe("Escape");
      expect(isHelpKey(k("?", { shiftKey: true }), field)).toBe(false);
    } finally {
      setCharacterKeys(true);
    }
    expect(plainKey(k("j"), field)).toBe("j");
    expect(isHelpKey(k("?", { shiftKey: true }), field)).toBe(true);
  });

  it("names only the arrows in hints while off", () => {
    expect(hintLine("messages", false)).not.toMatch(/\bR reply\b/);
    expect(hintLine("review", false)).toContain("↑ / ↓");
  });
});
