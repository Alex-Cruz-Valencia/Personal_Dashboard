import { describe, expect, it } from "vitest";
import { handleRpc, ToolInputError, type McpTool } from "./protocol";

const server = { name: "test", version: "1.0.0", instructions: "Read-only." };
const tools: McpTool[] = [
  { name: "echo", description: "Echo", inputSchema: { type: "object" }, run: async (a) => ({ got: a }) },
  { name: "boom", description: "Fails", inputSchema: { type: "object" }, run: async () => { throw new Error("secret detail"); } },
  { name: "picky", description: "Bad input", inputSchema: { type: "object" }, run: async () => { throw new ToolInputError("limit must be 1–50"); } },
];
const call = (msg: unknown) => handleRpc(msg, tools, server);

describe("handleRpc", () => {
  it("initializes with the client's version when supported, else the newest", async () => {
    expect(await call({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } })).toMatchObject({
      id: 1,
      result: { protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "test" }, instructions: "Read-only." },
    });
    expect(await call({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } })).toMatchObject({
      result: { protocolVersion: "2025-11-25" },
    });
  });

  it("answers no notification", async () => {
    expect(await call({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
  });

  it("lists tools without their code", async () => {
    const res = (await call({ jsonrpc: "2.0", id: "a", method: "tools/list" })) as { result: { tools: object[] } };
    expect(res.result.tools.map((t) => Object.keys(t))).toEqual([
      ["name", "description", "inputSchema"],
      ["name", "description", "inputSchema"],
      ["name", "description", "inputSchema"],
    ]);
  });

  it("returns a tool's result as JSON text", async () => {
    const res = (await call({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "echo", arguments: { x: 1 } } })) as {
      result: { content: { text: string }[] };
    };
    expect(JSON.parse(res.result.content[0].text)).toEqual({ got: { x: 1 } });
  });

  it("keeps an unexpected failure's details out of the answer", async () => {
    const res = await call({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "boom" } });
    expect(JSON.stringify(res)).not.toContain("secret detail");
    expect(res).toMatchObject({ result: { isError: true } });
  });

  it("passes a bad-input message through", async () => {
    expect(await call({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "picky" } })).toMatchObject({
      result: { isError: true, content: [{ text: "limit must be 1–50" }] },
    });
  });

  it("rejects unknown tools, bad arguments, unknown methods and junk", async () => {
    expect(await call({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "nope" } })).toMatchObject({ error: { code: -32602 } });
    expect(await call({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "echo", arguments: [1] } })).toMatchObject({ error: { code: -32602 } });
    expect(await call({ jsonrpc: "2.0", id: 8, method: "resources/list" })).toMatchObject({ error: { code: -32601 } });
    expect(await call({ hello: "world" })).toMatchObject({ id: null, error: { code: -32600 } });
    expect(await call({ jsonrpc: "2.0", id: { x: 1 }, method: "ping" })).toMatchObject({ id: null, error: { code: -32600 } });
  });

  it("handles a batch, leaving out notifications", async () => {
    const res = await call([
      { jsonrpc: "2.0", id: 1, method: "ping" },
      { jsonrpc: "2.0", method: "notifications/initialized" },
    ]);
    expect(res).toEqual([{ jsonrpc: "2.0", id: 1, result: {} }]);
  });
});
