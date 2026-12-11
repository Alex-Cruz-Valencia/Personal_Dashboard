import type { KeyVar } from "./fields";

/**
 * The decrypted saved keys in this server's memory, on `globalThis` so `instrumentation.ts` (which
 * loads them at startup) and the app's own module copies share one. `config.ts` reads it after the
 * environment; nothing here ever reaches the browser.
 */
export interface Overlay {
  values: Partial<Record<KeyVar, { value: string; savedAt: number }>>;
  /** The store's version when this copy was read. */
  version: number;
  /** When this server last compared versions (ms). */
  checkedAt: number;
}

const SLOT = Symbol.for("dashboard.savedKeys");
type Slot = { [SLOT]?: Overlay };

export function overlay(): Overlay | undefined {
  return (globalThis as Slot)[SLOT];
}

export function setOverlay(next: Overlay): void {
  (globalThis as Slot)[SLOT] = next;
}

/** A saved value for one variable, or undefined. */
export function savedValue(name: string): string | undefined {
  return overlay()?.values[name as KeyVar]?.value;
}
