import { NextResponse } from "next/server";
import { inEnvironment } from "@/lib/config";
import { checkKeys } from "@/lib/keys/check";
import { checksFor, KEY_FIELDS, parseKeyRequest, type KeyVar } from "@/lib/keys/fields";
import { keysStatus, saveKeys, syncKeys } from "@/lib/keys/store";
import { rejectInPrivacy } from "@/lib/privacy-guard";
import { rejectCrossSite } from "@/lib/request-guard";

export const dynamic = "force-dynamic";

/**
 * Save or remove service keys from Settings → Connections. Fails closed (`keysStatus`), only from
 * the dashboard's own page (Origin required), never in privacy mode. Each new value is checked with
 * one read-only call first; the answer never contains a value.
 */
export async function POST(request: Request) {
  const foreign = rejectCrossSite(request);
  if (foreign) return foreign;
  if (!request.headers.get("origin")) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const hidden = rejectInPrivacy(request);
  if (hidden) return hidden;
  const status = keysStatus();
  if (!status.enabled) return NextResponse.json({ error: status.reason }, { status: 400 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Nothing to save." }, { status: 400 });
  }
  const req = parseKeyRequest(body);
  if (!req.ok) return NextResponse.json({ error: req.error }, { status: 400 });

  const names = [...Object.keys(req.set), ...req.remove] as KeyVar[];
  const pinned = names.find((n) => inEnvironment(n));
  if (pinned) return NextResponse.json({ error: `${KEY_FIELDS[pinned].label} is set in the environment, which always wins. Change it there.` }, { status: 409 });

  await syncKeys();
  const problem = await checkKeys(checksFor(Object.keys(req.set) as KeyVar[]), req.set);
  if (problem) return NextResponse.json({ error: problem }, { status: 422 });

  try {
    await saveKeys(req.set, req.remove);
  } catch {
    console.error("[keys] Couldn't save keys.");
    return NextResponse.json({ error: "Couldn't save it: the dashboard's storage didn't answer. Try again." }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
