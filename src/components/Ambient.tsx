"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ambientGlance, needsYouCount, type GlanceSource } from "@/lib/ambient-glance";
import { buildAttention } from "@/lib/attention";
import { useDismissedConflicts } from "@/lib/conflict-state";
import { useHiddenReplyIds } from "@/lib/reply-state";
import { sceneSky } from "@/lib/day-part";
import { dateLineFor } from "@/lib/format";
import type { DashboardSettings, Theme } from "@/lib/settings";
import type { AgendaEvent, TodayInfo, Weather } from "@/lib/types";
import { useNowSeconds } from "@/lib/use-now";
import { useEventDetail } from "./EventDetail";
import { AMBIENT_EVENT, formatClock, useFocusMaybe } from "./Focus";
import { WeatherScene } from "./WeatherScene";
import { phaseLabel } from "@/lib/focus-cycle";

/**
 * Ambient: a screen to leave up, not to use. Just the time over the day's sky (stars and
 * meteors at night, sun and slow beams by day), full screen, with the cursor hidden when idle
 * and the display kept awake. Any key, click or tap goes back to the dashboard.
 */
const NO_KEYS: readonly string[] = [];

/** The ⚙ choices the ambient screen shares with the page. */
type AmbientSky = Pick<DashboardSettings, "lightPalette" | "lightSky" | "skyTheme" | "skyPart">;

/** The clock opens Ambient: click it, or Enter or Space on it. No button of its own on the page. */
export function AmbientClock({
  children,
  ...props
}: {
  children: ReactNode;
  today: TodayInfo;
  weather: Weather;
  use24: boolean;
  theme: Theme;
  frozen: boolean;
  settings: AmbientSky;
  /** The glance line's data (lib/ambient-glance.ts); null leaves the clock alone. */
  glance?: GlanceSource | null;
}) {
  const [on, setOn] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  // The focus cycle's break opens Ambient on its own, so the break happens off the dashboard.
  useEffect(() => {
    const open = () => setOn(true);
    window.addEventListener(AMBIENT_EVENT, open);
    return () => window.removeEventListener(AMBIENT_EVENT, open);
  }, []);
  const detail = useEventDetail();
  // Leaving full screen reflows the page, so the card opens once it has settled, beside the clock.
  const openEvent = useCallback(
    (e: AgendaEvent) => {
      setOn(false);
      setTimeout(() => {
        if (wrap.current) detail.open(e, wrap.current);
      }, 200);
    },
    [detail],
  );
  const openNeeds = useCallback(() => {
    setOn(false);
    setTimeout(() => {
      const strip = document.querySelector<HTMLElement>("section.attn");
      if (!strip) return;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      strip.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
      strip.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    }, 200);
  }, []);
  return (
    <>
      <div
        ref={wrap}
        role="button"
        tabIndex={0}
        className="ambient-open"
        aria-label="Open Ambient, a full-screen clock"
        title="Full-screen clock"
        onClick={() => setOn(true)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          setOn(true);
        }}
      >
        {children}
      </div>
      {on ? <AmbientScreen {...props} onExit={() => setOn(false)} onEvent={openEvent} onNeeds={openNeeds} /> : null}
    </>
  );
}

function AmbientScreen({
  today,
  weather,
  use24,
  theme,
  frozen,
  settings,
  glance: source = null,
  onExit,
  onEvent,
  onNeeds,
}: {
  today: TodayInfo;
  weather: Weather;
  use24: boolean;
  theme: Theme;
  frozen: boolean;
  settings: AmbientSky;
  glance?: GlanceSource | null;
  onExit: () => void;
  onEvent: (e: AgendaEvent) => void;
  onNeeds: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [idle, setIdle] = useState(false);
  const cycle = useFocusMaybe();
  const resting = cycle?.cycle && (cycle.cycle.phase === "break" || cycle.cycle.phase === "ready") ? cycle.cycle : null;
  // A `?now=` preview holds Ambient at that hour too, so the glance line can be previewed.
  const secs = useNowSeconds(today, frozen || today.preview === true);
  const hh = Math.floor(secs / 3600) % 24;
  const mm = Math.floor((secs % 3600) / 60);
  const hour = secs / 3600;
  const { isDay, time } = sceneSky(hour, weather, settings);
  // The same count as the attention strip: its "It's fine" conflicts and snoozed replies are left out here too.
  const hidden = useHiddenReplyIds();
  const okConflicts = useDismissedConflicts(source?.needs?.okShared ?? NO_KEYS);
  const minute = Math.floor(secs / 60);
  const glance = useMemo(() => {
    if (!source) return null;
    const nowHour = minute / 60;
    const n = source.needs;
    const needs = n
      ? needsYouCount(
          buildAttention({
            agenda: source.agenda ?? [],
            tasks: n.tasks,
            replies: n.replies.filter((r) => !r.id || !hidden.has(r.id)),
            waiting: n.waiting.filter((w) => !hidden.has(w.id)),
            nowHour,
            todayIso: today.iso,
          }).filter((it) => !it.okKey || !okConflicts.has(it.okKey)),
        )
      : null;
    return ambientGlance({ agenda: source.agenda, needs, nowHour, choice: source.choice });
  }, [source, minute, hidden, okConflicts, today.iso]);

  const exit = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    onExit();
  }, [onExit]);
  /** Out of full screen, then on to what was tapped (which closes Ambient itself). */
  const leave = (then: () => void) => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    then();
  };

  useEffect(() => {
    // Full screen and an awake display where the browser allows; it works without either.
    void ref.current?.requestFullscreen?.().catch(() => {});
    // Browsers drop the wake lock whenever the tab is hidden, so ask again each time it comes back.
    let lock: { release: () => Promise<void> } | null = null;
    let open = true;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    const keepAwake = () => {
      if (document.visibilityState !== "visible") return;
      void nav.wakeLock?.request("screen").then((l) => {
        if (open) lock = l;
        else void l.release().catch(() => {});
      }).catch(() => {});
    };
    keepAwake();
    document.addEventListener("visibilitychange", keepAwake);

    // Leaving full screen (Esc) leaves ambient too. The first change is entering it.
    const onFs = () => {
      if (!document.fullscreenElement) onExit();
    };
    // Enter or Space on a glance item opens it; every other key goes back.
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if ((e.key === "Enter" || e.key === " ") && t?.closest(".ambient__glance")) return;
      exit();
    };
    // The cursor fades after a few still seconds.
    let t: ReturnType<typeof setTimeout>;
    const onMove = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), 2500);
    };
    onMove();
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointermove", onMove);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointermove", onMove);
      clearTimeout(t);
      open = false;
      document.removeEventListener("visibilitychange", keepAwake);
      void lock?.release().catch(() => {});
    };
  }, [exit, onExit]);

  const h = use24 ? String(hh).padStart(2, "0") : String(hh % 12 === 0 ? 12 : hh % 12);
  return createPortal(
    <div
      ref={ref}
      className={`ambient ${isDay ? "ambient--day" : "ambient--night"}${time ? " ambient--sky" : ""}${idle ? " ambient--idle" : ""}`}
      data-theme={theme === "system" ? undefined : theme}
      data-palette={settings.lightPalette}
      data-lightsky={settings.lightSky}
      style={time ? ({ "--sun-x": `${time.sunX}%`, "--sun-y": `${time.sunY}%` } as CSSProperties) : undefined}
      role="dialog"
      aria-label="Ambient screen. Press any key to go back."
      onClick={exit}
    >
      <WeatherScene variant="page" sky={weather.sky} isDay={isDay} fenced={false} time={time} />
      <span className="ambient__orb" aria-hidden="true" />
      <div className="ambient__center">
        <div className="ambient__time">
          {h}
          <span className="ambient__colon">:</span>
          {String(mm).padStart(2, "0")}
          {use24 ? null : <span className="ambient__ampm">{hh >= 12 ? "pm" : "am"}</span>}
        </div>
        <div className="ambient__date">{dateLineFor(today.iso)}</div>
        {resting ? (
          <p className={`ambient__break${resting.phase === "ready" ? " ambient__break--over" : ""}`}>
            {resting.phase === "ready"
              ? "Break's over. Come back and start the next focus block."
              : `${phaseLabel(resting)} · ${formatClock(cycle!.cycleRemainingMs)} · Stand up, look away, move.`}
          </p>
        ) : null}
        {glance ? (
          // Steps up (accent, larger) under ten minutes to a start. Statically: no animation, no sound.
          <p className={`ambient__glance${glance.event?.near ? " ambient__glance--near" : ""}`}>
            {glance.event ? (
              <button
                type="button"
                className="ambient__glance-item ambient__glance-event"
                onClick={(e) => {
                  e.stopPropagation();
                  const ev = glance.event!.event;
                  leave(() => onEvent(ev));
                }}
              >
                {glance.event.text}
              </button>
            ) : null}
            {glance.event && glance.needs ? <span className="ambient__glance-sep" aria-hidden="true">·</span> : null}
            {glance.needs ? (
              <button
                type="button"
                className="ambient__glance-item"
                onClick={(e) => {
                  e.stopPropagation();
                  leave(onNeeds);
                }}
              >
                {glance.needs.text}
              </button>
            ) : null}
          </p>
        ) : null}
      </div>
      <p className="ambient__hint">Press any key or click to go back</p>
    </div>,
    document.body,
  );
}
