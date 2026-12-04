import { describe, expect, it } from "vitest";
import { parseAction } from "./message-action";

describe("parseAction", () => {
  it("accepts archive and its undo on email", () => {
    expect(parseAction({ channel: "work", action: "archive", sourceId: "18c2f0a9b1d3e4f5" })).toEqual({ channel: "work", action: "archive", messageId: "18c2f0a9b1d3e4f5" });
    expect(parseAction({ channel: "personal", action: "unarchive", sourceId: "18c2f0a9b1d3e4f5" })?.action).toBe("unarchive");
  });

  it("carries the conversation for whole-thread archive", () => {
    expect(parseAction({ channel: "school", action: "archive", sourceId: "18c2f0a9b1d3e4f5", threadId: "18c2f0a9b1d3e4f0" })).toEqual({
      channel: "school",
      action: "archive",
      messageId: "18c2f0a9b1d3e4f5",
      threadId: "18c2f0a9b1d3e4f0",
    });
    expect(parseAction({ channel: "personal", action: "unarchive", sourceId: "18c2f0a9b1d3e4f5", threadId: "18c2f0a9b1d3e4f0" })?.threadId).toBe("18c2f0a9b1d3e4f0");
    expect(parseAction({ channel: "work", action: "archive", sourceId: "18c2f0a9b1d3e4f5", threadId: "../x" })).toBeNull();
    expect(parseAction({ channel: "work", action: "archive", sourceId: "18c2f0a9b1d3e4f5", threadId: 42 })).toBeNull();
  });

  it("accepts mark read on Slack only", () => {
    expect(parseAction({ channel: "slack", action: "read", sourceId: "D0AB12CD3:1764790000.123456" })).toEqual({
      channel: "slack",
      action: "read",
      slack: { channel: "D0AB12CD3", ts: "1764790000.123456" },
    });
    expect(parseAction({ channel: "work", action: "read", sourceId: "18c2f0a9b1d3e4f5" })).toBeNull();
    expect(parseAction({ channel: "slack", action: "archive", sourceId: "D0AB12CD3:1764790000.123456" })).toBeNull();
  });

  it("refuses odd ids and unknown actions", () => {
    for (const body of [
      { channel: "work", action: "archive", sourceId: "../../users/x" },
      { channel: "work", action: "trash", sourceId: "18c2f0a9b1d3e4f5" },
      { channel: "slack", action: "read", sourceId: "D0AB12CD3:1764790000.123456:x" },
      { channel: "slack", action: "read", sourceId: "general:1764790000.123456" },
      { channel: "nope", action: "archive", sourceId: "18c2f0a9b1d3e4f5" },
      null,
    ]) expect(parseAction(body)).toBeNull();
  });
});
