/**
 * Server-only Composio client. The dashboard reaches the accounts connected in Composio through
 * Composio Connect's MCP endpoint, with the Connect key (`ck_…`, Composio → Settings → API Key)
 * in `x-consumer-api-key`. Every call is checked against `allowlist.ts` first, carries a timeout,
 * and never logs arguments or results (they hold mail and messages). Errors name the tool and a
 * status or short reason only, which `source-issues.ts` turns into a fixable notice.
 */

import "server-only";
import { config } from "@/lib/config";
import { assertAllowed, type ComposioTool } from "./allowlist";
import { unwrapExecute } from "./mcp";

const ENDPOINT = "https://connect.composio.dev/mcp";
const TIMEOUT_MS = 25_000;

function apiKey(): string {
  const key = config.composio.apiKey;
  if (!key) throw new Error("Composio isn't configured (COMPOSIO_API_KEY)");
  return key;
}

let nextId = 1;

/**
 * Runs one allowed tool on one connected account (its Composio id or alias, e.g.
 * `gmail_buran-hunker`). Throws on anything but a clean success.
 */
export async function runTool<T>(slug: ComposioTool, account: string, args: Record<string, unknown>, todoLabel?: string): Promise<T> {
  assertAllowed(slug, args, todoLabel);
  const id = nextId++;
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "x-consumer-api-key": apiKey(),
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: {
        name: "COMPOSIO_MULTI_EXECUTE_TOOL",
        arguments: {
          tools: [{ tool_slug: slug, arguments: args, account }],
          sync_response_to_workbench: false,
          thought: "Morning dashboard refresh",
        },
      },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Composio ${slug} responded ${res.status}`);
  return unwrapExecute<T>(await res.text(), id, slug);
}
