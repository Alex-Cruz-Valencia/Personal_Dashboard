// Fails the build if code that could SEND or DELETE email is added. This app only drafts and archives;
// see src/lib/google/no-send.ts. Run automatically before `next build` and by `npm run lint`.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("../src", import.meta.url).pathname;
const SKIP = new Set(["src/lib/google/no-send.ts"]);
const FORBIDDEN = [
  [/\/(messages|drafts)\/send\b/i, "a Gmail send endpoint"],
  [/auth\/gmail\.(send|compose)\b/i, "a Gmail scope that grants sending"],
  [/["'`]https:\/\/mail\.google\.com\/["'`]/, "the full-mailbox Gmail scope"],
  [/\.send\(\s*\{[^}]*\b(raw|userId)\b/, "a Gmail client send call"],
  // Composio can send on the user's behalf; the dashboard only reads and files (lib/composio/allowlist.ts).
  [/\b(GMAIL|OUTLOOK)_(SEND|REPLY|FORWARD|CREATE_EMAIL_DRAFT)\w*/, "a Composio email send tool"],
  [/\bSLACK_(SEND|POST|SCHEDULE|CHAT_POST|REPLY|UPDATE_A_MESSAGE)\w*/, "a Composio Slack posting tool"],
  // Email is archived, never trashed or deleted (no-send.ts refuses these calls too).
  [/\/(messages|threads)\/\$\{[^}]+\}\/(un)?trash\b/, "a Gmail trash endpoint"],
  [/\/(messages|threads)\/batch(Delete|Trash)\b/, "a Gmail bulk delete"],
  [/\bGMAIL_(MOVE_TO_TRASH|DELETE|BATCH_DELETE)\w*/, "a Composio email delete tool"],
];

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(ts|tsx|js|mjs)$/.test(name)) yield p;
  }
}

const hits = [];
for (const file of files(ROOT)) {
  const rel = relative(join(ROOT, ".."), file);
  // Tests name the forbidden calls on purpose, to prove they're refused.
  if (SKIP.has(rel) || /\.test\.(ts|tsx)$/.test(rel)) continue;
  const text = readFileSync(file, "utf8");
  for (const [re, what] of FORBIDDEN) if (re.test(text)) hits.push(`${rel}: ${what}`);
}
if (hits.length) {
  console.error("Never-send guardrail failed. This app saves drafts only:\n" + hits.map((h) => "  - " + h).join("\n"));
  process.exit(1);
}
console.log("never-send check: ok");
