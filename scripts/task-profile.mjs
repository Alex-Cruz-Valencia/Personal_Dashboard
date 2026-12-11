// "How I make tasks", the profile behind every AI task suggestion (src/lib/llm/task-style.ts).
//   npm run task:profile mine   read-only look through Todoist (open tasks + about a year of completed ones)
//                               -> .data/task-history.json: counts and samples to (re)write the rules from
//   npm run task:profile push   .data/task-profile.json -> the Redis/KV store, when one is configured
//   npm run task:profile pull   the stored profile -> .data/task-profile.json, to edit it by hand
//   npm run task:profile show   print the stored profile, the task-wording corrections Clarify has collected,
//                               and the Clarify suggestions changed by hand (the learning loop, src/lib/llm/ai-feedback.ts)
// Mining only GETs from Todoist. Every file lives in the gitignored .data/ folder; never committed.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const env = process.env;
const kvUrl = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
const kvTok = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
const KEY = "dashboard:task-profile";
const CORRECTIONS = "dashboard:task-corrections";
const PROFILE = ".data/task-profile.json";
const HISTORY = ".data/task-history.json";
const kv = (cmd, ...args) =>
  fetch(kvUrl, { method: "POST", headers: { authorization: `Bearer ${kvTok}` }, body: JSON.stringify([cmd, ...args]) })
    .then((r) => r.json())
    .then((d) => d.result);
const stored = async (key, file) => {
  if (kvUrl && kvTok) {
    const v = await kv("GET", key);
    return v ? JSON.parse(v) : null;
  }
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};

const mode = process.argv[2];
mkdirSync(".data", { recursive: true });
if (mode === "push") {
  const profile = JSON.parse(readFileSync(PROFILE, "utf8"));
  if (!Array.isArray(profile.rules)) throw new Error(`${PROFILE} needs a "rules" list`);
  profile.updatedAt = new Date().toISOString();
  writeFileSync(PROFILE, JSON.stringify(profile, null, 2));
  if (!kvUrl || !kvTok) console.log(`No Redis/KV configured; the app reads ${PROFILE} directly.`);
  else console.log("stored:", await kv("SET", KEY, JSON.stringify(profile)));
} else if (mode === "pull") {
  const profile = await stored(KEY, PROFILE);
  if (!profile) console.log("Nothing stored yet.");
  else {
    writeFileSync(PROFILE, JSON.stringify(profile, null, 2));
    console.log(`wrote ${PROFILE}`);
  }
} else if (mode === "show") {
  const changed = ((await stored("dashboard:ai-corrections", ".data/ai-corrections.json")) ?? []).filter((c) => c.source === "clarify");
  console.log(JSON.stringify({ profile: await stored(KEY, PROFILE), corrections: await stored(CORRECTIONS, ".data/task-corrections.json"), clarifyChanges: changed }, null, 2));
} else if (mode === "mine") {
  await mine();
} else {
  console.error("usage: npm run task:profile -- mine | push | pull | show");
  process.exit(1);
}

async function mine() {
  if (!env.TODOIST_API_TOKEN) throw new Error("TODOIST_API_TOKEN isn't set");
  const BASE = "https://api.todoist.com/api/v1";
  async function all(path, params = {}) {
    const out = [];
    let cursor;
    do {
      const u = new URL(`${BASE}/${path}`);
      for (const [k, v] of Object.entries({ limit: 200, ...params, ...(cursor ? { cursor } : {}) })) u.searchParams.set(k, v);
      const res = await fetch(u, { headers: { authorization: `Bearer ${env.TODOIST_API_TOKEN}` }, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`${path} ${res.status}`);
      const d = await res.json();
      out.push(...(d.results ?? d.items ?? []));
      cursor = d.next_cursor;
    } while (cursor);
    return out;
  }
  const projects = new Map((await all("projects")).map((p) => [p.id, p.name]));
  const sections = new Map((await all("sections")).map((s) => [s.id, s.name]));
  const open = await all("tasks");
  const done = [];
  const day = 86_400_000;
  for (let i = 0; i < 4; i++) {
    const until = new Date(Date.now() - i * 90 * day);
    const since = new Date(until.getTime() - 89 * day);
    done.push(...(await all("tasks/completed/by_completion_date", { since: since.toISOString(), until: until.toISOString() })));
  }
  const rows = [...open.map((t) => [t, "open"]), ...done.map((t) => [t, "done"])].map(([t, state]) => ({
    state,
    title: t.content,
    hasNotes: Boolean(t.description),
    project: projects.get(t.project_id) ?? "?",
    section: sections.get(t.section_id) ?? null,
    labels: t.labels ?? [],
    priority: 5 - (t.priority ?? 1), // the API's 4 is Todoist's P1
    due: Boolean(t.due),
    deadline: Boolean(t.deadline),
    subtask: Boolean(t.parent_id),
  }));
  const count = (f) => Object.entries(rows.reduce((m, r) => ((m[f(r)] = (m[f(r)] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);
  const words = rows.map((r) => r.title.split(/\s+/).length).sort((a, b) => a - b);
  const sample = (proj) => rows.filter((r) => r.project === proj).slice(0, 25).map((r) => ({ title: r.title, section: r.section, priority: r.priority }));
  const history = {
    minedAt: new Date().toISOString(),
    total: rows.length,
    open: open.length,
    done: done.length,
    projects: count((r) => r.project),
    sections: count((r) => `${r.project} / ${r.section}`).filter(([k]) => !k.endsWith("/ null")),
    priority: count((r) => `P${r.priority}`),
    labels: count((r) => r.labels.join(",") || "(none)"),
    firstWords: count((r) => r.title.split(/\s+/)[0].toLowerCase()).slice(0, 40),
    medianWords: words[Math.floor(words.length / 2)],
    withNotes: rows.filter((r) => r.hasNotes).length,
    withDeadline: rows.filter((r) => r.deadline).length,
    samples: Object.fromEntries([...projects.values()].map((p) => [p, sample(p)]).filter(([, s]) => s.length)),
  };
  writeFileSync(HISTORY, JSON.stringify(history, null, 2));
  console.log(`wrote ${HISTORY}: ${rows.length} tasks (${open.length} open, ${done.length} completed). Rewrite ${PROFILE} from it, then push.`);
}
