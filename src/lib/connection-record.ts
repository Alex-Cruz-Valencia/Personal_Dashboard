import "server-only";
import { features } from "./config";
import { mergeRecord, recordsFromLoad, type ReadRecord, type SourceId } from "./connection-rows";
import type { TrainingData } from "./health";
import type { NutritionData } from "./nutrition";

/**
 * What the last page render saw for each source, so Settings → Connections can say "Read 4 min ago"
 * or show the last failure without reading every service again. Memory only (one server
 * instance; empty after a restart, which the page says), on `globalThis` so every route's copy of
 * this module shares it. Holds states and short reasons, never data, tokens or message text.
 */
const KEY = Symbol.for("dashboard.connectionRecords");
type Store = Partial<Record<SourceId, ReadRecord>>;
const g = globalThis as unknown as Record<symbol, Store | undefined>;
const store = (): Store => (g[KEY] ??= {});

export function recordSource(id: SourceId, rec: ReadRecord): void {
  store()[id] = mergeRecord(store()[id], rec);
}

/** Record what a My day render read (from its Connections list). */
export function recordLoad(list: Parameters<typeof recordsFromLoad>[0], at = Date.now()): void {
  for (const [id, rec] of Object.entries(recordsFromLoad(list, at))) recordSource(id as SourceId, rec);
}

export function readRecords(): Store {
  return { ...store() };
}

/** Record what a Health render read from Hevy and FatSecret: states and sync times only. */
export function recordHealthReads(training: TrainingData, nutrition: NutritionData, at = Date.now()): void {
  if (features.hevy && training.source !== "sample") {
    recordSource(
      "hevy",
      training.source === "unavailable"
        ? { at, ok: false, detail: training.message ?? "Hevy couldn't load" }
        : { at, ok: true, syncedAt: training.syncedAt ? Date.parse(training.syncedAt) : null },
    );
  }
  if (nutrition.status === "connected") recordSource("fatsecret", { at, ok: true });
  else if (nutrition.status === "unavailable") recordSource("fatsecret", { at, ok: false, detail: "FatSecret couldn't be read", fix: { text: "Check the connection", href: "/health/connect/fatsecret" } });
}
