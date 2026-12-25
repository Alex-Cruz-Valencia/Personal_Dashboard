"use client";

import { useEffect } from "react";
import { tabGlance } from "@/lib/tab-title";
import type { TabTitle as TabTitleChoice } from "@/lib/settings";
import type { AgendaEvent, TodayInfo } from "@/lib/types";
import { useNowSeconds } from "@/lib/use-now";
import { useFocus } from "./Focus";

/**
 * My day's tab title as a glance ("Event in 12m · 2 due"). Renders nothing; writes document.title
 * on the minute tick and puts the page's own title back when it goes. While a Focus session
 * exists, Focus owns the title and this stands aside.
 */
export function TabTitle({ mode, privacy, agenda, tasks, today, frozen }: {
  mode: TabTitleChoice;
  privacy: boolean;
  /** Null when that source isn't live: no part for it. */
  agenda: AgendaEvent[] | null;
  tasks: { overdueDays?: number }[] | null;
  today: TodayInfo;
  frozen: boolean;
}) {
  const { session, cycle } = useFocus();
  const seconds = useNowSeconds(today, frozen, 60);
  const glance = session || cycle ? null : tabGlance({ mode, privacy, agenda, tasks, nowHour: seconds / 3600 });

  useEffect(() => {
    if (!glance) return;
    let original = document.title;
    document.title = glance;
    // Next writes the page's metadata title back after hydration and refreshes; keep the glance,
    // and remember what it wrote so leaving puts the right title back.
    const watch = new MutationObserver(() => {
      if (document.title === glance) return;
      original = document.title;
      document.title = glance;
    });
    watch.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      watch.disconnect();
      document.title = original;
    };
  }, [glance]);

  return null;
}
