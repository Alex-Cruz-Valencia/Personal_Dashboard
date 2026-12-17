"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatHour } from "@/lib/format";
import {
  cameBack,
  diffSnapshots,
  LAST_LOOK_KEY,
  parseSnapshot,
  sinceLine,
  takeSnapshot,
  type LookInput,
  type LookSnapshot,
} from "@/lib/since-last-look";

/** How long to wait for the refresh that follows a return before trusting the data already on the page. */
const SETTLE_MS = 8000;
/** While the page is in view, "last seen" moves forward this often (the tab may close without warning). */
const HEARTBEAT_MS = 60_000;

function read(): LookSnapshot | null {
  try {
    return parseSnapshot(localStorage.getItem(LAST_LOOK_KEY));
  } catch {
    return null;
  }
}

/** "2:10pm", or "Tue 9:10pm" when the last look was another day, in the dashboard's time zone. */
function sinceLabel(at: number, sameDay: boolean, timeZone: string, use24: boolean): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "numeric", hourCycle: "h23", weekday: "short" }).formatToParts(new Date(at));
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    const time = formatHour(Number(get("hour")) + Number(get("minute")) / 60, use24);
    return sameDay ? time : `${get("weekday")} ${time}`;
  } catch {
    return "your last look";
  }
}

export interface SinceLook {
  text: string;
  dismiss: () => void;
}

/**
 * One dismissible line on return after half an hour or more away: "Since 2:10pm: 2 new messages,
 * 1 event moved." It compares this browser's last snapshot of ids and times (lib/since-last-look.ts)
 * with what's on the page now; no content is stored. Off in privacy mode and the demo, whose ids
 * aren't the real ones. A hook, so the snapshot keeps saving while the prompt slot shows something
 * else; `SinceLine` draws it.
 */
export function useSinceLastLook({
  todayIso,
  timeZone,
  use24,
  messages,
  events,
  tasks,
  off,
}: {
  todayIso: string;
  timeZone: string;
  use24: boolean;
  messages: LookInput["messages"];
  events: LookInput["events"];
  tasks: LookInput["tasks"];
  off: boolean;
}): SinceLook | null {
  const current = useMemo(() => takeSnapshot({ at: 0, day: todayIso, messages, events, tasks }), [todayIso, messages, events, tasks]);
  const fingerprint = JSON.stringify(current);
  const [pending, setPending] = useState<{ before: LookSnapshot; ready: boolean; fingerprint: string } | null>(null);
  const latest = useRef(current);
  useEffect(() => {
    latest.current = current;
  }, [current]);

  useEffect(() => {
    if (off) return;
    const save = () => {
      try {
        localStorage.setItem(LAST_LOOK_KEY, JSON.stringify({ ...latest.current, at: Date.now() }));
      } catch {
        /* storage full or blocked: the line just won't show */
      }
    };
    const arrive = (ready: boolean) => {
      const before = read();
      if (cameBack(before, Date.now())) setPending({ before: before as LookSnapshot, ready, fingerprint: JSON.stringify(latest.current) });
      save();
    };
    let settle: ReturnType<typeof setTimeout> | undefined;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") return save();
      // Coming back: the page still shows what it had; AutoRefresh is fetching what's new.
      arrive(false);
      clearTimeout(settle);
      settle = setTimeout(() => setPending((p) => (p && !p.ready ? { ...p, ready: true } : p)), SETTLE_MS);
    };
    // A fresh load already has fresh data.
    if (document.visibilityState === "visible") arrive(true);
    const beat = setInterval(() => {
      if (document.visibilityState === "visible") save();
    }, HEARTBEAT_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", save);
    return () => {
      clearInterval(beat);
      clearTimeout(settle);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", save);
    };
  }, [off]);

  // Keep the stored snapshot current while the page is in view, so the next return compares with this.
  useEffect(() => {
    if (off || document.visibilityState !== "visible") return;
    try {
      localStorage.setItem(LAST_LOOK_KEY, JSON.stringify({ ...current, at: Date.now() }));
    } catch {
      /* ignore */
    }
  }, [off, current]);

  // Ready once the refresh after a return has landed (the data changed), or the wait ran out.
  if (off || !pending || !(pending.ready || pending.fingerprint !== fingerprint)) return null;
  const text = sinceLine(diffSnapshots(pending.before, current), sinceLabel(pending.before.at, pending.before.day === todayIso, timeZone, use24));
  return text ? { text, dismiss: () => setPending(null) } : null;
}

export function SinceLine({ look }: { look: SinceLook }) {
  return (
    <div className="since" role="status">
      <span className="since__text">{look.text}</span>
      <button type="button" className="since__x" aria-label="Dismiss" title="Dismiss" onClick={look.dismiss}>
        ×
      </button>
    </div>
  );
}
