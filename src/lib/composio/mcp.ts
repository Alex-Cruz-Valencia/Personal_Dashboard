/**
 * Reading answers from Composio Connect's MCP endpoint, which is how the dashboard reaches the
 * accounts connected in Composio (Slack, work and school Google). Pure, tested directly.
 *
 * A call is a JSON-RPC `tools/call` of `COMPOSIO_MULTI_EXECUTE_TOOL` with one tool; the answer
 * comes as server-sent events whose `data:` line holds the JSON-RPC result. Its text content is
 * Composio's own JSON: `{ successful, data: { results: [{ response: { successful, data, error } }] } }`.
 */

export class ComposioToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ComposioToolError";
  }
}

/** The JSON-RPC message with `id`, from an SSE stream or a plain JSON body. */
function rpcMessage(body: string, id: number): { result?: unknown; error?: { message?: string } } {
  const candidates = body.trimStart().startsWith("{") ? [body] : body.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim());
  for (const c of candidates) {
    try {
      const m = JSON.parse(c) as { id?: number; result?: unknown; error?: { message?: string } };
      if (m.id === id) return m;
    } catch {
      /* a keep-alive or partial line */
    }
  }
  throw new ComposioToolError("Composio sent no answer");
}

/** The one tool's own data, or a short error naming what failed (never the arguments). */
export function unwrapExecute<T>(body: string, id: number, slug: string): T {
  const msg = rpcMessage(body, id);
  if (msg.error) throw new ComposioToolError(`Composio ${slug} failed: ${String(msg.error.message ?? "error").slice(0, 120)}`);
  const result = msg.result as { content?: { type?: string; text?: string }[]; isError?: boolean } | undefined;
  const text = result?.content?.find((c) => c.type === "text")?.text ?? "";
  let outer: { successful?: boolean; error?: unknown; data?: { results?: { response?: { successful?: boolean; data?: unknown; error?: unknown } }[] } };
  try {
    outer = JSON.parse(text);
  } catch {
    throw new ComposioToolError(`Composio ${slug} failed: ${text.slice(0, 120) || "empty answer"}`);
  }
  const inner = outer.data?.results?.[0]?.response as { successful?: boolean; data?: unknown; error?: unknown; data_preview?: unknown } | undefined;
  // Too big to send inline: Composio sends a cut-down preview. A partial list would quietly
  // miss messages, so it's an error instead.
  if (inner && inner.data == null && inner.data_preview != null) {
    throw new ComposioToolError(`Composio ${slug} failed: answer too large to read in full`);
  }
  const why = inner?.error ?? outer.error;
  if (result?.isError || outer.successful === false || !inner || inner.successful === false || inner.data == null) {
    throw new ComposioToolError(`Composio ${slug} failed: ${(typeof why === "string" ? why : why ? JSON.stringify(why) : "no data").slice(0, 120)}`);
  }
  return inner.data as T;
}
