"use client";

import { useEffect, useSyncExternalStore } from "react";
import { characterKeysEnabled, hintLine, setCharacterKeys, subscribeCharacterKeys } from "@/lib/shortcuts";

/**
 * Copies ⚙ General → Single-key shortcuts into the shared switch every key listener reads
 * (`characterKeyAllowed`, `lib/shortcuts.ts`). Mounted once by `Footline`, so it's on every page.
 */
export function SingleKeysSync({ on }: { on: boolean }) {
  useEffect(() => {
    setCharacterKeys(on);
  }, [on]);
  return null;
}

/** Whether single-key shortcuts are on: for hints that name keys. The server render assumes on. */
export function useCharacterKeys(): boolean {
  return useSyncExternalStore(subscribeCharacterKeys, characterKeysEnabled, () => true);
}

/** A panel's one-line key hint (`hintLine`), naming only the arrows while single keys are off. */
export function KeysHint({ scope, className }: { scope: "review" | "messages"; className: string }) {
  const on = useCharacterKeys();
  return (
    <p className={className} aria-hidden="true">
      {hintLine(scope, on)}
    </p>
  );
}
