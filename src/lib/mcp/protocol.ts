/**
 * A small, stateless MCP server: JSON-RPC 2.0 over one HTTP POST, answered as plain JSON (the
 * Streamable HTTP transport allows that). Tools only, no sessions, prompts, resources or streams,
 * which is all a read-only dashboard needs. Pure, so tests drive it without a server.
 */

/** Newest first. A client asking for one of these gets it back; anything else gets the newest. */
export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;

export interface McpTool {
  name: string;
  title?: string;
  description: string;
  inputSchema: { type: "object"; properties?: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };
  /** Hints for clients, e.g. whether a tool only reads. */
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean; title?: string };
  run(args: Record<string, unknown>): Promise<unknown>;
}

export interface McpServerInfo {
  name: string;
  version: string;
  instructions?: string;
}

type Id = string | number | null;
type RpcResponse =
  | { jsonrpc: "2.0"; id: Id; result: unknown }
  | { jsonrpc: "2.0"; id: Id; error: { code: number; message: string } };

const ok = (id: Id, result: unknown): RpcResponse => ({ jsonrpc: "2.0", id, result });
const fail = (id: Id, code: number, message: string): RpcResponse => ({ jsonrpc: "2.0", id, error: { code, message } });

export const PARSE_ERROR = -32700;
export const INVALID_REQUEST = -32600;
export const METHOD_NOT_FOUND = -32601;
export const INVALID_PARAMS = -32602;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const validId = (v: unknown): v is string | number => typeof v === "string" || (typeof v === "number" && Number.isFinite(v));

/**
 * One JSON-RPC message (or an old-style batch) in, the answer out. Null when nothing goes back:
 * notifications such as `notifications/initialized` get no reply.
 */
export async function handleRpc(message: unknown, tools: McpTool[], server: McpServerInfo): Promise<RpcResponse | RpcResponse[] | null> {
  if (Array.isArray(message)) {
    if (!message.length) return fail(null, INVALID_REQUEST, "Empty batch.");
    const out = (await Promise.all(message.map((m) => one(m, tools, server)))).filter((r): r is RpcResponse => r !== null);
    return out.length ? out : null;
  }
  return one(message, tools, server);
}

async function one(msg: unknown, tools: McpTool[], server: McpServerInfo): Promise<RpcResponse | null> {
  if (!isObject(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    // A reply from the client (result/error, no method) needs no answer either.
    if (isObject(msg) && msg.jsonrpc === "2.0" && !("method" in msg) && ("result" in msg || "error" in msg)) return null;
    return fail(isObject(msg) && validId(msg.id) ? msg.id : null, INVALID_REQUEST, "Not a JSON-RPC 2.0 request.");
  }
  if (!("id" in msg)) return null; // notification
  if (!validId(msg.id)) return fail(null, INVALID_REQUEST, "Request id must be a string or number.");
  const id = msg.id;
  const params = isObject(msg.params) ? msg.params : {};

  switch (msg.method) {
    case "initialize": {
      const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      const version = (PROTOCOL_VERSIONS as readonly string[]).includes(asked) ? asked : PROTOCOL_VERSIONS[0];
      return ok(id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: server.name, version: server.version },
        ...(server.instructions ? { instructions: server.instructions } : {}),
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, {
        tools: tools.map((t) => ({
          name: t.name,
          ...(t.title ? { title: t.title } : {}),
          description: t.description,
          inputSchema: t.inputSchema,
          ...(t.annotations ? { annotations: t.annotations } : {}),
        })),
      });
    case "tools/call": {
      const tool = tools.find((t) => t.name === params.name);
      if (!tool) return fail(id, INVALID_PARAMS, `Unknown tool: ${String(params.name)}`);
      if (params.arguments !== undefined && !isObject(params.arguments)) return fail(id, INVALID_PARAMS, "Tool arguments must be an object.");
      const args = (params.arguments as Record<string, unknown> | undefined) ?? {};
      try {
        const result = await tool.run(args);
        return ok(id, { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] });
      } catch (err) {
        // A tool failing is a result the model can read, not a protocol error.
        const text = err instanceof ToolInputError ? err.message : "The dashboard couldn't read this right now.";
        return ok(id, { content: [{ type: "text", text }], isError: true });
      }
    }
    default:
      return fail(id, METHOD_NOT_FOUND, `Method not supported: ${msg.method}`);
  }
}

/** Thrown by a tool for bad arguments; its message is safe to show. Anything else stays generic. */
export class ToolInputError extends Error {}
