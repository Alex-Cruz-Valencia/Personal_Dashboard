import { describe, expect, it } from "vitest";
import { unwrapExecute } from "./mcp";

const sse = (id: number, inner: unknown, isError = false) =>
  `: connected\n\nevent: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(inner) }], isError } })}\n\n`;

describe("unwrapExecute", () => {
  it("returns the tool's data", () => {
    const body = sse(3, { successful: true, data: { results: [{ response: { successful: true, data: { emailAddress: "me@x.edu" } } }] } });
    expect(unwrapExecute<{ emailAddress: string }>(body, 3, "GMAIL_GET_PROFILE").emailAddress).toBe("me@x.edu");
  });

  it("throws the tool's own error, short", () => {
    const body = sse(4, { successful: true, data: { results: [{ response: { successful: false, error: "missing_scope" } }] } });
    expect(() => unwrapExecute(body, 4, "SLACK_SEARCH_MESSAGES")).toThrow(/SLACK_SEARCH_MESSAGES failed: missing_scope/);
  });

  it("refuses a cut-down preview instead of using part of a list", () => {
    const body = sse(9, { successful: true, data: { results: [{ response: { successful: true, data_preview: { messages: {} } } }] } });
    expect(() => unwrapExecute(body, 9, "SLACK_SEARCH_MESSAGES")).toThrow(/too large/);
  });

  it("throws on a JSON-RPC error or a missing answer", () => {
    expect(() => unwrapExecute(JSON.stringify({ jsonrpc: "2.0", id: 5, error: { message: "Unauthorized" } }), 5, "X")).toThrow(/Unauthorized/);
    expect(() => unwrapExecute(": connected\n\n", 6, "X")).toThrow(/no answer/);
  });
});
