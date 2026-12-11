// No "server-only" here: `instrumentation.ts` loads this outside the React server layer. It uses node:fs and
// node:crypto, so it can never reach a browser bundle.
import { Redis } from "@upstash/redis";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isKeyVar, keysAvailability, parseSecretsKey, type KeysAvailability, type KeyVar } from "./fields";
import { overlay, setOverlay, type Overlay } from "./overlay";
import { seal, unseal } from "./seal";

/**
 * Saved service keys (Settings → Connections), encrypted with `DASHBOARD_SECRETS_KEY`: Redis when
 * configured (`dashboard:keys`, required on Vercel), else the gitignored `.data/keys.json`. Values
 * stay on the server: the page learns only which variables are saved and when.
 */

const redisUrl = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const kv = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

const KEY = "dashboard:keys";
const VERSION_KEY = "dashboard:keys:version";
const DIR = join(process.cwd(), ".data");
const FILE = join(DIR, "keys.json");
/** How often a warm server checks whether another one saved a key. */
const RECHECK_MS = 60_000;

const secretsKey = () => parseSecretsKey(process.env.DASHBOARD_SECRETS_KEY);

export function keysStatus(): KeysAvailability {
  return keysAvailability({
    secretsKey: secretsKey() !== null,
    onVercel: Boolean(process.env.VERCEL),
    switchedOn: process.env.DASHBOARD_KEYS_IN_UI === "true",
    forceMock: process.env.DASHBOARD_FORCE_MOCK === "true",
    storage: kv !== null,
  });
}

type Stored = Pick<Overlay, "values" | "version">;
const EMPTY: Stored = { values: {}, version: 0 };

function decode(key: Buffer, sealed: string): Stored {
  const raw = JSON.parse(unseal(key, sealed)) as { version?: unknown; values?: unknown };
  const values: Overlay["values"] = {};
  if (raw.values && typeof raw.values === "object") {
    for (const [name, v] of Object.entries(raw.values)) {
      const e = v as { value?: unknown; savedAt?: unknown };
      if (isKeyVar(name) && typeof e?.value === "string" && typeof e.savedAt === "number") values[name] = { value: e.value, savedAt: e.savedAt };
    }
  }
  return { values, version: typeof raw.version === "number" ? raw.version : 0 };
}

async function readVersion(): Promise<number> {
  if (kv) return Number((await kv.get<number | string>(VERSION_KEY)) ?? 0) || 0;
  try {
    return (JSON.parse(await readFile(FILE, "utf8")) as { version?: number }).version ?? 0;
  } catch {
    return 0;
  }
}

async function readStored(key: Buffer): Promise<Stored> {
  let sealed: string | null = null;
  if (kv) sealed = await kv.get<string>(KEY);
  else {
    try {
      sealed = (JSON.parse(await readFile(FILE, "utf8")) as { sealed?: string }).sealed ?? null;
    } catch {
      sealed = null;
    }
  }
  return sealed ? decode(key, sealed) : EMPTY;
}

async function writeStored(key: Buffer, next: Stored): Promise<void> {
  const sealed = seal(key, JSON.stringify(next));
  if (kv) {
    await kv.set(KEY, sealed);
    await kv.set(VERSION_KEY, next.version);
    return;
  }
  if (process.env.VERCEL) throw new Error("Saving keys on Vercel needs the dashboard's Redis.");
  await mkdir(DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify({ version: next.version, sealed }), { mode: 0o600 });
  await rename(tmp, FILE);
}

/**
 * Read the saved keys into this server's memory. At startup (`instrumentation.ts`) and on demand;
 * a failure leaves no saved keys in use and says so once, without any value or detail.
 */
export async function loadKeys(): Promise<void> {
  const key = secretsKey();
  if (!key || process.env.DASHBOARD_FORCE_MOCK === "true") {
    setOverlay({ ...EMPTY, checkedAt: Date.now() });
    return;
  }
  try {
    setOverlay({ ...(await readStored(key)), checkedAt: Date.now() });
  } catch {
    console.error("[keys] Couldn't read the saved keys (wrong DASHBOARD_SECRETS_KEY or storage unavailable); using the environment only.");
    setOverlay({ ...EMPTY, checkedAt: Date.now() });
  }
}

/** Pick up a key another server instance saved: one cheap version read at most once a minute. */
export async function syncKeys(): Promise<void> {
  const now = overlay();
  if (!now) return loadKeys();
  if (Date.now() - now.checkedAt < RECHECK_MS || !secretsKey()) return;
  try {
    const version = await readVersion();
    if (version !== now.version) await loadKeys();
    else setOverlay({ ...now, checkedAt: Date.now() });
  } catch {
    setOverlay({ ...now, checkedAt: Date.now() });
  }
}

/** Apply a save (new values, removals) on top of what's stored now, and use it at once. */
export async function saveKeys(set: Partial<Record<KeyVar, string>>, remove: readonly KeyVar[]): Promise<void> {
  const key = secretsKey();
  if (!key || !keysStatus().enabled) throw new Error("Entering keys isn't available here.");
  const current = await readStored(key);
  const values = { ...current.values };
  const at = Date.now();
  for (const [name, value] of Object.entries(set) as [KeyVar, string][]) values[name] = { value, savedAt: at };
  for (const name of remove) delete values[name];
  const next: Stored = { values, version: Math.max(at, current.version + 1) };
  await writeStored(key, next);
  setOverlay({ ...next, checkedAt: at });
}

/** When each saved variable was saved: what the page may know. */
export function savedTimes(): Partial<Record<KeyVar, { savedAt: number }>> {
  const values = overlay()?.values ?? {};
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { savedAt: v!.savedAt }]));
}
