"use client";

import { useEffect } from "react";
import { adoptPrefs } from "@/lib/prefs-cookie";
import type { DashboardSettings } from "@/lib/settings";
import type { PrefStamps } from "@/lib/prefs-sync";

/**
 * After a render that merged in another device's settings, writes them into this browser's cookie
 * too, so Settings, Export and the next change start from what's showing (`lib/prefs-sync.ts`).
 */
export function PrefsCookieSync({ stored, at }: { stored: Partial<DashboardSettings>; at: PrefStamps }) {
  const key = JSON.stringify([stored, at]);
  useEffect(() => {
    const [values, stamps] = JSON.parse(key) as [Partial<DashboardSettings>, PrefStamps];
    adoptPrefs({ values, at: stamps });
  }, [key]);
  return null;
}
