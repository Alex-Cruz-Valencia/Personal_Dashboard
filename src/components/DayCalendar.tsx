"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent, type WheelEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { meetingRuns, upNext, upNextKey, upNextWhen } from "@/lib/attention";
import { endOfDayShown } from "@/lib/day-part";
import { unanswered } from "@/lib/event-status";
import { isTypingTarget, joinTarget } from "@/lib/meeting-link";
import { characterKeyAllowed } from "@/lib/shortcuts";
import { hideBanner, showBanner, useHiddenBanners } from "@/lib/banner-state";
import { hideUpNext, showUpNext, useHiddenUpNext } from "@/lib/upnext-state";
import { blockHeight, eventFit } from "@/lib/event-fit";
import { decimalHourToTimeInput, formatHour, layoutOverlaps } from "@/lib/format";
import { cascade, hourLabel, shortSpan, shortTime } from "@/lib/gcal-look";
import { isTaskBlock, minutesLabel } from "@/lib/plan";
import { taskMinutes } from "@/lib/task-minutes";
import { draggedTask, setDraggedTask } from "@/lib/task-drag";
import type { ShownSettings } from "@/lib/settings";
import { use24Hour } from "@/lib/settings";
import type { AgendaEvent, ArcWindow, SliceSource, TodayInfo, Weather, WeekDay } from "@/lib/types";
import { offerUndo, write } from "@/lib/undo";
import { nowJumped, useNowSeconds } from "@/lib/use-now";
import { EndOfDay } from "./EndOfDay";
import { useEventDetail } from "./EventDetail";
import { formatClock, useFocus } from "./Focus";
import { CycleStatus } from "./FocusCycle";
import { Popover } from "./Popover";
import { SourceMark } from "./SourceMark";
import { StaleTag } from "./StaleTag";
import { DayDetail } from "./WeekStrip";

/** Pixels per hour. A 30-minute event is 28px: room for a one-line title. */
const HOUR_PX = 56;
/** Where "now" sits in the view when the calendar centres on it (fraction of the height). */
const NOW_AT = 0.4;
/** Untouched this long (ms) and off-centre: drift back to now by itself. */
const IDLE_RETURN_MS = 60_000;
/** With past events tucked away, the calendar starts this many hours before now (to the hour above). */
const PAST_KEEP_H = 1;
/** All-day banners shown above the hours before the rest fold behind "+N more". */
const ALL_DAY_SHOWN = 3;
/** Upward scroll (px of wheel delta) past the top it takes to bring the tucked-away hours back. */
const PULL_WHEEL_PX = 450;
/** The same for a touch drag down from the top. */
const PULL_TOUCH_PX = 120;
/** A pause this long (ms) between wheel events ends a pull, and the calendar springs back. */
const PULL_GAP_MS = 220;
/** How far (px) the hours give way under a full pull. */
const PULL_GIVE_PX = 36;
/** Dragging and drawing snap to this many hours (15 minutes). */
const SNAP = 0.25;
/** How far past the calendar's edge a dragged task block pops off. */
const POP_PX = 8;
/** A pointer that moves less than this many px is a click, not a drag. */
const DRAG_PX = 4;
/** Within this many px of the scroller's edge a drag scrolls it. */
const EDGE_PX = 30;

const weekdayShort = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }).toUpperCase();

interface Span {
  start: number;
  end: number;
}

interface DayCalendarProps {
  /** Extra controls in the header, after the title (PROTOTYPE: conflict chips). */
  headExtra?: ReactNode;
  agenda: AgendaEvent[];
  /** Today's all-day events, as banners above the hours. */
  allDay?: AgendaEvent[];
  arc: ArcWindow;
  today: TodayInfo;
  settings: ShownSettings;
  /** Demo mode: "now" stays at the sample time. */
  frozen?: boolean;
  /** Google is connected: events can be dragged, resized and drawn. */
  editable?: boolean;
  source?: SliceSource;
  /** Why today's events couldn't load, shown over the empty day. */
  error?: string | null;
  /** Google's stored sign-in is dead — offer a reconnect link on the tag. */
  reconnect?: boolean;
  /** The Google Calendar logo: only when Google is a source, not for a calendar made only of links. */
  googleMark?: boolean;
  /** The read failed; `agenda` is its last good read, from this time (epoch ms). */
  asOf?: number | null;
  /** Today's sunset (decimal hours); the goodnight scene can start once it's dark. */
  sunset?: number;
  /** Tomorrow's forecast, for the end-of-day look at tomorrow. */
  forecast?: Weather["tomorrow"];
  /** Tomorrow's agenda and tasks, for "Plan tomorrow" (null when neither source is readable). */
  tomorrow?: WeekDay | null;
}

/**
 * Today as a vertical day view, the way Google Calendar draws it: hours down
 * the left, events as blocks sized by duration, overlapping events side by
 * side, a line at the current time. Click an event for its details; when
 * Google is connected, drag one to move it, drag its bottom edge to resize it,
 * or drag on an empty stretch to add a new one. Nothing is saved until you let go.
 */
export function DayCalendar({ headExtra = null, agenda: rawAgenda, allDay: allAllDay = [], arc, today, settings, frozen = false, editable = false, source = "live", error = null, reconnect = false, googleMark = true, asOf = null, tomorrow = null, sunset, forecast }: DayCalendarProps) {
  const use24 = use24Hour(settings);
  const { open, isSelected } = useEventDetail();
  const focus = useFocus();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const landed = useRef(false);

  // The now-line and event states move on their own between the 60s server refreshes.
  const nowSec = useNowSeconds(today, frozen, 15);
  const nowHour = nowSec / 3600;
  // Back after a while (the tab slept): the now line snaps to the time instead of gliding there.
  // Stored with the time it was judged against, so the snap lasts exactly that one move.
  const [lastNow, setLastNow] = useState({ at: nowSec, snap: false });
  if (lastNow.at !== nowSec) setLastNow({ at: nowSec, snap: nowJumped(lastNow.at, nowSec) });
  const hours = arc.to - arc.from;
  const height = hours * HOUR_PX;
  const y = (h: number) => (Math.min(Math.max(h, arc.from), arc.to) - arc.from) * HOUR_PX;
  const router = useRouter();

  // A moved event shows at its new time at once; the override only applies to the
  // agenda it was made against, so the next server render replaces it.
  const [moved, setMoved] = useState<Record<string, Span & { base: AgendaEvent[] }>>({});
  const hiddenBanners = useHiddenBanners();
  const allDay = allAllDay.filter((e) => !hiddenBanners.has(e.id ?? e.name));
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const agenda = rawAgenda.filter((e) => !e.id || !gone.has(e.id)).map((e) => {
    const m = e.id ? moved[e.id] : undefined;
    return m && m.base === rawAgenda ? { ...e, start: m.start, end: m.end } : e;
  });
  const lanes = layoutOverlaps(agenda);
  const next = upNext(agenda, nowHour);
  const runs = meetingRuns(agenda, nowHour);
  // The readout under the heading, unless × hid it for this event.
  const hiddenUpNext = useHiddenUpNext();
  const readoutKey = next ? upNextKey(today.iso, next.event) : null;
  const readout = next && readoutKey && !hiddenUpNext.has(readoutKey) ? next : null;
  // Join: from ten minutes before a meeting with a call link until it ends, on the readout's line
  // (named when it's a different event, e.g. the next call while this one runs). "j" does the same.
  const joinable = readout && !focus.session && !focus.cycle ? joinTarget(agenda, nowHour, readout.event) : null;
  const join = joinable?.link ?? null;
  const joinOther = joinable && joinable.event !== readout?.event ? joinable.event.name : null;
  useEffect(() => {
    if (!join) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "j" || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey || ev.defaultPrevented || ev.repeat || !characterKeyAllowed(ev)) return;
      const target = ev.target as HTMLElement | null;
      // Inside a panel with its own keys (the day review, Clarify, Messages), J means "next" there.
      if (isTypingTarget(target) || target?.closest?.("dialog, [role='dialog'], [data-keyscope]")) return;
      ev.preventDefault();
      window.open(join, "_blank", "noopener,noreferrer");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [join]);
  /** The event the readout just pointed at: its block pulses for a moment. */
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nowVisible = nowHour >= arc.from && nowHour <= arc.to;

  const hourMarks: number[] = [];
  for (let h = Math.ceil(arc.from); h <= Math.floor(arc.to); h++) hourMarks.push(h);

  const nowY = y(nowHour);
  const [away, setAway] = useState<"up" | "down" | null>(null);
  const lastTouch = useRef(0);

  // Past events: by default the calendar starts about an hour before now and the rest of the
  // morning sits above the top edge, out of sight. A firm pull up past the top brings it back; scrolling back down tucks it away again.
  const [showPast, setShowPast] = useState(false);
  const [snap, setSnap] = useState(false);
  // The card is only as tall as the day left needs; while the morning is open it keeps the height it had.
  const [lockH, setLockH] = useState<number | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  // How much of the calendar is visible: the end-of-day block is never taller than this.
  const [viewH, setViewH] = useState<number | null>(null);
  const collapsed = settings.pastEvents === "hide" && !showPast;
  const gcal = settings.calLook === "google";
  const [showAllDay, setShowAllDay] = useState(false);
  // "That's the day" is all or nothing (endOfDayShown): once it's evening (dark out, or the
  // wind-down hour, whichever is first) and nothing today is still ahead, it takes the whole
  // calendar and the hours go. Until then it isn't drawn at all. A firm pull up, or "Today's
  // hours" in the scene, brings the hours back (without the scene); "Now" returns to it.
  const dayDone = endOfDayShown(agenda, nowHour, settings.windDown, sunset);
  const sceneFull = dayDone && !showPast;
  /** Pulling up past the top reveals something: tucked-away morning hours, or the whole day. */
  const pullable = collapsed || sceneFull;
  /** Where the calendar starts while the past is tucked away. */
  const tuckFrom = dayDone ? arc.to : Math.min(Math.max(Math.floor(nowHour - PAST_KEEP_H), arc.from), arc.to);
  const viewFrom = collapsed ? tuckFrom : arc.from;
  const hiddenPx = (viewFrom - arc.from) * HOUR_PX;
  const hiddenCount = collapsed ? agenda.filter((e) => e.end <= viewFrom).length : 0;
  const shift = useRef(0);
  /** Change the layout without the slide, so the view doesn't visibly jump. */
  const instant = (change: () => void) => {
    setSnap(true);
    change();
    setTimeout(() => setSnap(false), 80);
  };
  const reveal = () => {
    // Leaving the scene lands on the now line; otherwise what was on screen stays put.
    shift.current = sceneFull ? 0 : hiddenPx;
    setLockH(cardRef.current?.offsetHeight ?? null);
    instant(() => setShowPast(true));
  };
  // Scrolling up past the top meets resistance: the hours give a little, "Earlier today" fades
  // in, and only a firm, continued pull brings the morning back. Momentum from scrolling up to
  // the top doesn't count: a pull starts with a fresh gesture made while already at the top.
  const [pull, setPull] = useState(0);
  const pullRef = useRef({ acc: 0, last: 0, armed: false, touchY: null as number | null });
  const pullTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endPull = () => {
    pullRef.current.acc = 0;
    setPull(0);
  };
  const onPullWheel = (ev: WheelEvent<HTMLDivElement>) => {
    const p = pullRef.current;
    const now = Date.now();
    const gap = now - p.last;
    p.last = now;
    if (!pullable || ev.currentTarget.scrollTop > 0 || ev.deltaY >= 0) {
      if (p.acc) endPull();
      return;
    }
    if (!p.armed) {
      // Still the tail of the scroll that got here: wait for it to stop.
      if (gap < PULL_GAP_MS) return;
      p.armed = true;
    }
    if (gap >= PULL_GAP_MS) p.acc = 0;
    const px = ev.deltaMode === 1 ? -ev.deltaY * 16 : -ev.deltaY;
    p.acc += Math.min(px, 120);
    if (pullTimer.current) clearTimeout(pullTimer.current);
    if (p.acc >= PULL_WHEEL_PX) {
      endPull();
      reveal();
      return;
    }
    setPull(p.acc / PULL_WHEEL_PX);
    pullTimer.current = setTimeout(endPull, PULL_GAP_MS);
  };
  const onPullTouchStart = (ev: TouchEvent<HTMLDivElement>) => {
    pullRef.current.touchY = pullable && ev.currentTarget.scrollTop <= 0 ? ev.touches[0].clientY : null;
  };
  const onPullTouchMove = (ev: TouchEvent<HTMLDivElement>) => {
    const y0 = pullRef.current.touchY;
    if (y0 == null) return;
    setPull(Math.min(Math.max((ev.touches[0].clientY - y0) / PULL_TOUCH_PX, 0), 1));
  };
  const onPullTouchEnd = () => {
    if (pullRef.current.touchY == null) return;
    pullRef.current.touchY = null;
    if (pull >= 1) reveal();
    endPull();
  };

  // Easy back in: once the morning is open, scrolling down to where the tucked view started
  // (or to the bottom, when "That's the day" has the whole calendar) tucks it away again.
  const lastTop = useRef(0);
  const retuck = (el: HTMLDivElement) => {
    const top = el.scrollTop;
    const was = lastTop.current;
    lastTop.current = top;
    if (!showPast || (settings.pastEvents !== "hide" && !dayDone) || top <= was) return;
    const tuckPx = (tuckFrom - arc.from) * HOUR_PX;
    const line = Math.min(tuckPx, el.scrollHeight - el.clientHeight - 2);
    if (line <= 0 || was >= line || top < line) return;
    shift.current = -tuckPx;
    instant(() => {
      setShowPast(false);
      setLockH(null);
    });
  };
  // Keep what was on screen where it was when the tucked-away hours come back above it (or leave).
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (el && shift.current) el.scrollTop = Math.max(0, el.scrollTop + shift.current);
    // Hours brought back over "That's the day" (the only way in once the day is done) open on now.
    if (el && showPast && dayDone) el.scrollTop = Math.max(0, nowY - el.clientHeight * NOW_AT);
    shift.current = 0;
    if (el) lastTop.current = el.scrollTop;
    // Only when the hours come or go: following nowY would pull the view back every tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPast]);

  /** Is the now line off screen (and which way), or well outside the comfortable middle? */
  const measure = useCallback(() => {
    const el = scrollerRef.current;
    // With "That's the day" up there are no hours on screen to be away from.
    if (!el || !nowVisible || el.querySelector(".vcal__eod")) return { dir: null as "up" | "down" | null, off: false };
    const rel = (nowY - hiddenPx - el.scrollTop) / el.clientHeight;
    return { dir: rel < 0 ? ("up" as const) : rel > 1 ? ("down" as const) : null, off: rel < 0.12 || rel > 0.75 };
  }, [nowY, nowVisible, hiddenPx]);

  const goNow = useCallback(
    (smooth: boolean) => {
      const el = scrollerRef.current;
      if (!el) return;
      if (settings.pastEvents === "hide") {
        // The top of the calendar is already about an hour before now.
        if (showPast) instant(() => { setShowPast(false); setLockH(null); });
        el.scrollTo({ top: 0, behavior: smooth && !showPast ? "smooth" : "auto" });
        return;
      }
      if (dayDone && showPast) {
        // The hours were pulled back over "That's the day": Now goes back to the scene.
        instant(() => { setShowPast(false); setLockH(null); });
        el.scrollTo({ top: 0 });
        return;
      }
      const anchor = nowVisible ? nowY : y(agenda[0]?.start ?? arc.from);
      el.scrollTo({ top: Math.max(0, anchor - el.clientHeight * NOW_AT), behavior: smooth ? "smooth" : "auto" });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nowY, nowVisible, agenda, arc.from, settings.pastEvents, showPast, dayDone],
  );

  const maxHour = Math.min(arc.to, 23.75);
  const clampSpan = (start: number, end: number): Span => {
    const dur = end - start;
    const s0 = Math.min(Math.max(start, arc.from), maxHour - Math.min(dur, maxHour - arc.from));
    return { start: s0, end: Math.min(maxHour, s0 + dur) };
  };
  const hourAt = (clientY: number) => {
    const el = scrollerRef.current;
    if (!el) return arc.from;
    return arc.from + (clientY - el.getBoundingClientRect().top + el.scrollTop + hiddenPx) / HOUR_PX;
  };
  const edgeScroll = (clientY: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (clientY < r.top + EDGE_PX) el.scrollTop -= 12;
    else if (clientY > r.bottom - EDGE_PX) el.scrollTop += 12;
  };

  /**
   * The readout's click: bring its event into view (a third of the way down) and make its block pulse.
   * `at` (epoch ms, from the click) counts as touching the calendar, so the quiet-minute drift back to
   * now doesn't undo it at once.
   */
  const goToEvent = (e: AgendaEvent, at: number) => {
    const el = scrollerRef.current;
    if (el) el.scrollTo({ top: Math.max(0, y(e.start) - hiddenPx - el.clientHeight / 3), behavior: "smooth" });
    lastTouch.current = at;
    setFlash(upNextKey(today.iso, e));
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), 2000);
  };

  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tell = (msg: string) => {
    setNotice(msg);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 7000);
  };

  /** Drag in progress: which event, and where it would land. */
  const [drag, setDrag] = useState<(Span & { id: string; popped?: boolean }) | null>(null);
  const dragRef = useRef<{ id: string; mode: "move" | "resize"; h0: number; span: Span; active: boolean; latest: Span | null; out?: boolean } | null>(null);
  const suppressClick = useRef(false);

  const saveMove = async (id: string, span: Span) => {
    const was = rawAgenda.find((e) => e.id === id);
    setMoved((m) => ({ ...m, [id]: { ...span, base: rawAgenda } }));
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          date: today.iso,
          startTime: decimalHourToTimeInput(span.start),
          endTime: decimalHourToTimeInput(span.end),
        }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "Couldn't move that event.");
      router.refresh();
      if (was) {
        offerUndo("Event moved", async () => {
          await write(`/api/events/${encodeURIComponent(id)}`, "PATCH", {
            date: today.iso,
            startTime: decimalHourToTimeInput(was.start),
            endTime: decimalHourToTimeInput(was.end),
          });
          setMoved((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id)));
        });
      }
    } catch (e) {
      setMoved((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id)));
      tell((e as Error).message);
    }
  };

  /** A new event being drawn: `locked` once the pointer is up and it's waiting for a name. */
  const [draft, setDraft] = useState<(Span & { locked: boolean }) | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftBusy, setDraftBusy] = useState(false);
  const drawRef = useRef<{ h0: number; active: boolean } | null>(null);

  const createDraft = async () => {
    const name = draftName.trim();
    if (!draft || !name || draftBusy) return;
    setDraftBusy(true);
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          date: today.iso,
          startTime: decimalHourToTimeInput(draft.start),
          endTime: decimalHourToTimeInput(draft.end),
        }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "Couldn't add that event.");
      const { id } = (await res.json()) as { id: string };
      setDraft(null);
      setDraftName("");
      router.refresh();
      offerUndo("Event added", () => write(`/api/events/${encodeURIComponent(id)}`, "DELETE"));
    } catch (e) {
      tell((e as Error).message);
    }
    setDraftBusy(false);
  };

  /** A task held over the day, and one just dropped until the refreshed agenda shows it. */
  const [dropAt, setDropAt] = useState<(Span & { name: string }) | null>(null);
  const [placed, setPlaced] = useState<(Span & { name: string; base: AgendaEvent[] }) | null>(null);

  /** Over the task card with a task's block, ready to take it off the calendar. */
  const markDropzone = (on: boolean) => document.querySelector(".column--tasks")?.classList.toggle("is-dropzone", on);
  const overTaskCard = (x: number, y: number) => {
    const r = document.querySelector(".column--tasks")?.getBoundingClientRect();
    return Boolean(r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  };
  /** Past the calendar's edge a task block pops off and follows the pointer. A little slack, so a drag along the edge doesn't flicker. */
  const pastCalendar = (x: number, y: number) => {
    const r = scrollerRef.current?.getBoundingClientRect();
    return Boolean(r && (x < r.left - POP_PX || x > r.right + POP_PX || y < r.top - POP_PX || y > r.bottom + POP_PX));
  };
  const [ghost, setGhost] = useState<{ name: string; when: string; color?: string; x: number; y: number; width: number } | null>(null);

  const unmark = (id: string) =>
    setGone((g) => {
      const next = new Set(g);
      next.delete(id);
      return next;
    });

  /** The block goes; the task stays open in Todoist, with its row as it was. */
  const removeBlock = async (id: string) => {
    const url = `/api/events/${encodeURIComponent(id)}`;
    setGone((g) => new Set(g).add(id));
    try {
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "Couldn't take that off the calendar.");
      router.refresh();
      offerUndo("Taken off your calendar", async () => {
        await write(url, "PATCH", { restore: true });
        unmark(id);
      });
    } catch (e) {
      unmark(id);
      tell((e as Error).message);
    }
  };

  const blockTask = async (id: string, name: string, span: Span) => {
    setPlaced({ ...span, name, base: rawAgenda });
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, date: today.iso, startTime: decimalHourToTimeInput(span.start), endTime: decimalHourToTimeInput(span.end), taskId: id }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "Couldn't add that to the calendar.");
      const { id: eventId } = (await res.json()) as { id: string };
      router.refresh();
      offerUndo("Added to your calendar", () => write(`/api/events/${encodeURIComponent(eventId)}`, "DELETE"));
    } catch (e) {
      setPlaced(null);
      tell((e as Error).message);
    }
  };

  const [planAnchor, setPlanAnchor] = useState<DOMRect | null>(null);

  // Land on the present before first paint.
  useLayoutEffect(() => {
    if (landed.current) return;
    landed.current = true;
    goNow(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => setViewH(el.clientHeight);
    queueMicrotask(measure);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A second screen gets scrolled, then left alone: drift back to now after a quiet minute,
  // and snap there when the tab comes back into view.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const touch = () => {
      lastTouch.current = Date.now();
    };
    const evs = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    evs.forEach((n) => el.addEventListener(n, touch, { passive: true }));
    const tick = () => {
      const m = measure();
      setAway(m.dir);
      if (m.off && Date.now() - lastTouch.current > IDLE_RETURN_MS) goNow(true);
    };
    const id = setInterval(tick, 5000);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastTouch.current > IDLE_RETURN_MS) goNow(false);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      evs.forEach((n) => el.removeEventListener(n, touch));
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [measure, goNow]);

  return (
    <section ref={cardRef} className={`card vcal${collapsed ? "" : " vcal--full"}${sceneFull ? " vcal--done" : ""}${asOf ? " vcal--stale" : ""}`} style={lockH ? { height: lockH } : undefined} aria-label="Today's calendar">
      <div className="vcal__head">
        <h2 className="card__title">
          {googleMark ? <SourceMark source="gcal" /> : null}
          Today
          <StaleTag source={source} reconnect={reconnect} asOf={asOf} timezone={today.timezone} use24={use24} />
        </h2>
        {headExtra}
        {focus.cycle ? (
          <CycleStatus />
        ) : focus.session ? (
          <div className="vcal__status vcal__focus-status" role="timer" aria-live="off">
            <span className="vcal__tag">Focus</span>
            <span className="vcal__name">{focus.session.name}</span>
            <span className="vcal__when">
              {focus.done ? "Complete" : formatClock(focus.remainingMs)}
              {!focus.done && focus.session.endsAt == null ? " paused" : ""}
            </span>
            {!focus.done ? (
              <button
                type="button"
                className="vcal__btn"
                onClick={focus.session.endsAt == null ? focus.resume : focus.pause}
              >
                {focus.session.endsAt == null ? "Resume" : "Pause"}
              </button>
            ) : null}
            <button type="button" className="vcal__btn" onClick={focus.stop}>
              {focus.done ? "Dismiss" : "Stop"}
            </button>
          </div>
        ) : readout && readoutKey ? (
          // Its own line under the heading: the event's color bar, a quiet label, the name, then the
          // clock time before the countdown. A click scrolls to the event and makes it pulse; × hides
          // the line for this event (every device, today), with undo.
          <div className="vcal__status vcal__upnext" role="timer" aria-live="off">
            <div className={`vcal__upnext-btn vcal__upnext--${readout.event.kind}`} data-color={readout.event.color}>
              <button
                type="button"
                className="vcal__upnext-go"
                title="Show it on the calendar"
                onClick={(ev) => goToEvent(readout.event, performance.timeOrigin + ev.timeStamp)}
              >
                <span className="vcal__tag">{readout.mode === "now" ? "Now" : "Next"}</span>
                <span className="vcal__name">{readout.name}</span>
                <span className="vcal__when">{upNextWhen(readout, (h) => formatHour(h, use24), minutesLabel)}</span>
              </button>
              {join ? (
                <a
                  className="vcal__join"
                  href={join}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Join ${joinOther ? `"${joinOther}"` : "the call"} (J)`}
                  aria-label={`Join ${joinOther ?? readout.name}`}
                  aria-keyshortcuts="j"
                >
                  {joinOther ? <>Join <span className="vcal__join-name">{joinOther}</span></> : "Join"}
                </a>
              ) : null}
              <button
                type="button"
                className="vcal__upnext-x"
                aria-label={`Hide "${readout.name}" from this line`}
                title="Hide this line until the next event"
                onClick={() => {
                  hideUpNext(readoutKey);
                  offerUndo("Line hidden", async () => showUpNext(readoutKey));
                }}
              >
                ×
              </button>
            </div>
          </div>
        ) : null}
        <button
          type="button"
          className="vcal__btn vcal__now-btn"
          onClick={() => goNow(true)}
          title="Scroll the calendar to the current time"
        >
          {away === "up" ? "↑ " : away === "down" ? "↓ " : ""}Now
        </button>
        {notice ? (
          <p className="vcal__notice" role="alert">
            {notice}
          </p>
        ) : null}
      </div>
      {source === "mock" && !asOf ? (
        <p className="card__error vcal__error" role="alert">
          Couldn&rsquo;t load today&rsquo;s events. {error ?? "See the notice above."}
        </p>
      ) : null}
      {allDay.length ? (
        <ul className="vcal__allday" aria-label="All day">
          {(showAllDay ? allDay : allDay.slice(0, ALL_DAY_SHOWN)).map((e) => {
            const key = e.id ?? e.name;
            return (
              <li key={key} className="vcal__allday-item">
                <button type="button" className="week__banner vcal__banner" data-color={e.color} title={e.name} onClick={(ev) => open(e, ev.currentTarget)}>
                  {e.name}
                </button>
                <button
                  type="button"
                  className="vcal__banner-hide"
                  aria-label={`Hide ${e.name} from the dashboard`}
                  title="Hide from the dashboard. It stays in Google Calendar."
                  onClick={() => {
                    hideBanner(key);
                    offerUndo("Hidden from the dashboard", async () => showBanner(key));
                  }}
                >
                  ×
                </button>
              </li>
            );
          })}
          {allDay.length > ALL_DAY_SHOWN ? (
            <li>
              <button type="button" className="vcal__allday-more" onClick={() => setShowAllDay(!showAllDay)}>
                {showAllDay ? "Show fewer" : `+${allDay.length - ALL_DAY_SHOWN} more`}
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
      {gcal ? (
        <div className="gcal__dayhead">
          <span className="gcal__dow">{weekdayShort(today.iso)}</span>
          <span className="gcal__date">{Number(today.iso.slice(8))}</span>
        </div>
      ) : null}
      <div className="vcal__wrap">
      <div
        className="vcal__scroller"
        ref={scrollerRef}
        style={viewH ? ({ "--view-h": `${viewH}px` } as CSSProperties) : undefined}
        onScroll={(ev) => {
          setAway(measure().dir);
          if (ev.currentTarget.scrollTop > 0) pullRef.current.armed = false;
          retuck(ev.currentTarget);
        }}
        onWheel={onPullWheel}
        onTouchStart={onPullTouchStart}
        onTouchMove={onPullTouchMove}
        onTouchEnd={onPullTouchEnd}
        onTouchCancel={endPull}
      >
        {collapsed && hiddenPx > 0 && !sceneFull ? (
          // Shows only while pulling (or focused, so the keyboard still has a way in).
          <div className="vcal__earlier" style={{ "--pull": pull } as CSSProperties}>
            <button type="button" onClick={reveal}>
              ↑ Earlier today{hiddenCount > 0 ? ` · ${hiddenCount} ${hiddenCount === 1 ? "event" : "events"}` : ""}
            </button>
          </div>
        ) : null}
        {sceneFull ? (
          <>
          <div className="vcal__earlier" style={{ "--pull": pull } as CSSProperties} aria-hidden="true">
            <button type="button" onClick={reveal} tabIndex={-1}>
              ↑ Today&rsquo;s hours
            </button>
          </div>
          <EndOfDay
            tomorrow={tomorrow}
            forecast={forecast}
            use24={use24}
            onPlan={(b) => setPlanAnchor(b.getBoundingClientRect())}
            onHours={reveal}
          />
          </>
        ) : (
        <>
        <div
          className={`vcal__body${snap ? " vcal__body--snap" : ""}${pull > 0 ? " vcal__body--pulling" : ""}`}
          style={{ height, marginTop: -hiddenPx, transform: pull > 0 ? `translateY(${pull * PULL_GIVE_PX}px)` : undefined }}
        >
          <div className="vcal__gutter" aria-hidden="true">
            {hourMarks.map((h) => (
              <span key={h} className="vcal__hour-label" style={{ top: y(h) }}>
                {h <= Math.ceil(viewFrom) ? "" : gcal && !use24 ? hourLabel(h) : formatHour(h, use24)}
              </span>
            ))}
          </div>

          <div
            className={`vcal__col${editable ? " vcal__col--editable" : ""}`}
            onPointerDown={(ev) => {
              if (!editable || ev.button !== 0 || ev.pointerType === "touch") return;
              if ((ev.target as HTMLElement).closest(".vcal__event, .vcal__draft")) return;
              const h0 = Math.floor(hourAt(ev.clientY) / SNAP) * SNAP;
              drawRef.current = { h0, active: false };
              ev.currentTarget.setPointerCapture(ev.pointerId);
              setDraftName("");
              setDraft({ ...clampSpan(h0, h0 + 0.5), locked: false });
            }}
            onPointerMove={(ev) => {
              const d = drawRef.current;
              if (!d) return;
              d.active = true;
              edgeScroll(ev.clientY);
              const h = hourAt(ev.clientY);
              const lo = Math.floor(Math.min(d.h0, h) / SNAP) * SNAP;
              const hi = Math.max(lo + SNAP, Math.ceil(Math.max(d.h0 + 0.01, h) / SNAP) * SNAP);
              setDraft({ ...clampSpan(lo, hi), locked: false });
            }}
            onPointerUp={(ev) => {
              const d = drawRef.current;
              drawRef.current = null;
              if (!d) return;
              ev.currentTarget.releasePointerCapture(ev.pointerId);
              // A bare click keeps the 30-minute default; a drag keeps what was drawn.
              setDraft((cur) => (cur ? { ...cur, locked: true } : cur));
            }}
            onPointerCancel={() => {
              drawRef.current = null;
              setDraft(null);
            }}
            onDragOver={(ev) => {
              const task = draggedTask();
              if (!editable || !task) return;
              ev.preventDefault();
              ev.dataTransfer.dropEffect = "copy";
              edgeScroll(ev.clientY);
              const start = Math.round(hourAt(ev.clientY) / SNAP) * SNAP;
              setDropAt({ ...clampSpan(start, start + taskMinutes(task) / 60), name: task.name });
            }}
            onDragLeave={(ev) => {
              if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) setDropAt(null);
            }}
            onDrop={(ev) => {
              const task = draggedTask();
              setDraggedTask(null);
              setDropAt(null);
              if (!editable || !task?.id || !dropAt) return;
              ev.preventDefault();
              void blockTask(task.id, task.name, dropAt);
            }}
          >
            {hourMarks.map((h) => (
              <div key={h} className="vcal__line" style={{ top: y(h) }} />
            ))}

            {/* Back-to-back runs: a quiet bracket down the column's edge; the header chip says what it is. */}
            {runs.map((r) => (
              <div
                key={`run${r.start}`}
                className="vcal__run"
                style={{ top: y(r.start) + 1, height: Math.max(8, y(r.end) - y(r.start) - 2) }}
                aria-hidden="true"
              />
            ))}

            {focus.session ? (
              <div
                className="vcal__focus"
                style={{
                  top: y(focus.session.startHour),
                  height: Math.max(20, y(focus.session.startHour + focus.session.durationMs / 3_600_000) - y(focus.session.startHour)),
                }}
                aria-hidden="true"
              >
                <i
                  className="vcal__focus-done"
                  style={{ height: `${Math.min(100, Math.max(0, (1 - focus.remainingMs / focus.session.durationMs) * 100))}%` }}
                />
                <span className="vcal__focus-label">Focus</span>
              </div>
            ) : null}

            {agenda.map((e, i) => {
              const dragging = drag && drag.id === e.id ? drag : null;
              const start = dragging ? dragging.start : e.start;
              const end = dragging ? dragging.end : e.end;
              // An event running past either end of today is drawn clipped; dragging it
              // would save the clipped times and cut the real event short.
              // The same goes for one past the hours shown: there's no room to drag it into.
              const canEdit = editable && Boolean(e.id) && e.start > 0 && e.end < 24 && e.start >= arc.from && e.end <= maxHour;
              const top = y(start);
              const h = blockHeight(y(end) - top, "day");
              const fit = eventFit(h, "day", Boolean(e.location || e.where));
              const { lane, lanes: n } = lanes[i];
              const box = gcal ? cascade(lane, n) : null;
              const state =
                e.end <= nowHour ? "past" : e.start <= nowHour ? "now" : e.start - nowHour <= 0.25 ? "soon" : "later";
              return (
                <div
                  key={e.id ?? `${e.name}${i}`}
                  data-color={e.color}
                  data-fit={fit.fit}
                  className={`vcal__event vcal__event--${e.kind} vcal__event--${state}${isSelected(e) ? " vcal__event--selected" : ""}${canEdit ? " vcal__event--editable" : ""}${dragging ? " vcal__event--dragging" : ""}${dragging?.popped ? " vcal__event--popped" : ""}${flash && flash === upNextKey(today.iso, e) ? " vcal__event--flash" : ""}${unanswered(e) ? " vcal__event--invite" : ""}`}
                  style={
                    {
                      top,
                      height: h,
                      left: box ? `${box.left}%` : `calc(${(lane / n) * 100}% + 2px)`,
                      width: box ? `calc(${box.width}% - 8px)` : `calc(${100 / n}% - 4px)`,
                      ...(box ? { zIndex: box.z } : null),
                      "--title-lines": fit.titleLines,
                      ...(start < viewFrom && end > viewFrom && h >= 26 ? { paddingTop: 3 + Math.min((viewFrom - start) * HOUR_PX, Math.max(0, h - 26)) } : null),
                    } as CSSProperties
                  }
                  role="button"
                  tabIndex={0}
                  aria-label={`${e.name}, ${formatHour(e.start, use24)} to ${formatHour(e.end, use24)}${unanswered(e) ? ", not answered yet" : ""}. Details`}
                  onPointerDown={(ev) => {
                    if (!canEdit || ev.button !== 0 || ev.pointerType === "touch") return;
                    dragRef.current = {
                      id: e.id as string,
                      mode: (ev.target as HTMLElement).dataset.resize === "1" ? "resize" : "move",
                      h0: hourAt(ev.clientY),
                      span: { start: e.start, end: e.end },
                      active: false,
                      latest: null,
                    };
                    ev.currentTarget.setPointerCapture(ev.pointerId);
                  }}
                  onPointerMove={(ev) => {
                    const d = dragRef.current;
                    if (!d || d.id !== e.id) return;
                    const dh = hourAt(ev.clientY) - d.h0;
                    if (!d.active) {
                      if (Math.abs(dh) * HOUR_PX < DRAG_PX) return;
                      d.active = true;
                    }
                    const popped = d.mode === "move" && isTaskBlock(e) && pastCalendar(ev.clientX, ev.clientY);
                    const out = popped && overTaskCard(ev.clientX, ev.clientY);
                    if (out !== d.out) {
                      d.out = out;
                      markDropzone(out);
                    }
                    if (popped) {
                      // It leaves its slot; if it's let go out here, it goes back there.
                      const { width } = ev.currentTarget.getBoundingClientRect();
                      d.latest = null;
                      setDrag({ id: d.id, ...d.span, popped: true });
                      setGhost((g) => ({
                        name: e.name,
                        when: `${formatHour(e.start, use24)} – ${formatHour(e.end, use24)}`,
                        color: e.color,
                        x: ev.clientX,
                        y: ev.clientY,
                        width: g?.width ?? width,
                      }));
                      return;
                    }
                    setGhost(null);
                    edgeScroll(ev.clientY);
                    const delta = Math.round(dh / SNAP) * SNAP;
                    const span =
                      d.mode === "move"
                        ? clampSpan(d.span.start + delta, d.span.end + delta)
                        : { start: d.span.start, end: Math.min(maxHour, Math.max(d.span.start + SNAP, d.span.end + delta)) };
                    d.latest = span;
                    setDrag({ id: d.id, ...span });
                  }}
                  onPointerUp={(ev) => {
                    const d = dragRef.current;
                    dragRef.current = null;
                    if (!d) return;
                    ev.currentTarget.releasePointerCapture(ev.pointerId);
                    if (!d.active) return;
                    suppressClick.current = true;
                    setTimeout(() => (suppressClick.current = false), 0);
                    const final = d.latest;
                    setDrag(null);
                    setGhost(null);
                    if (d.out) {
                      markDropzone(false);
                      void removeBlock(d.id);
                      return;
                    }
                    if (final && (final.start !== d.span.start || final.end !== d.span.end)) saveMove(d.id, final);
                  }}
                  onPointerCancel={() => {
                    dragRef.current = null;
                    setDrag(null);
                    setGhost(null);
                    markDropzone(false);
                  }}
                  onClick={(ev) => {
                    if (!suppressClick.current) open(e, ev.currentTarget);
                  }}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter" || ev.key === " ") {
                      ev.preventDefault();
                      open(e, ev.currentTarget);
                    }
                  }}
                >
                  <div className="vcal__event-title">
                    {e.name}
                    {/* A short block: "Sam/Tim Check-in, 9:15am" on one line. While dragging, the chip says it. */}
                    {!fit.timeLine && !dragging ? (
                      <span className="vcal__event-inline">, {gcal && !use24 ? shortTime(start) : formatHour(start, use24)}</span>
                    ) : null}
                  </div>
                  {fit.timeLine ? (
                    <div className="vcal__event-time">
                      {gcal && !use24 ? shortSpan(start, end) : `${formatHour(start, use24)} – ${formatHour(end, use24)}`}
                    </div>
                  ) : null}
                  {dragging && !fit.timeLine ? (
                    <div className="vcal__event-chip">
                      {formatHour(start, use24)} – {formatHour(end, use24)}
                    </div>
                  ) : null}
                  {canEdit && h >= 24 ? <i className="vcal__resize" data-resize="1" aria-hidden="true" /> : null}
                  {fit.whereLine ? (
                    <div className="vcal__event-where">{e.location || e.where}</div>
                  ) : null}
                  {state === "now" ? (
                    <i className="vcal__event-elapsed" style={{ height: `${Math.min(100, ((nowHour - e.start) / (e.end - e.start)) * 100).toFixed(1)}%` }} />
                  ) : null}
                </div>
              );
            })}

            {draft ? (
              <div
                className="vcal__event vcal__draft"
                style={{ top: y(draft.start), height: Math.max(20, y(draft.end) - y(draft.start) - 2), left: 2, right: 2 }}
              >
                {draft.locked ? (
                  <input
                    autoFocus
                    className="vcal__draft-input"
                    value={draftName}
                    disabled={draftBusy}
                    placeholder="New event"
                    aria-label="New event name"
                    onChange={(ev) => setDraftName(ev.target.value)}
                    onKeyDown={(ev) => {
                      if (ev.key === "Enter") createDraft();
                      if (ev.key === "Escape") setDraft(null);
                    }}
                    onBlur={() => !draftBusy && setDraft(null)}
                  />
                ) : null}
                <div className="vcal__event-time">
                  {formatHour(draft.start, use24)} – {formatHour(draft.end, use24)}
                </div>
              </div>
            ) : null}

            {dropAt ?? (placed?.base === rawAgenda ? placed : null) ? (
              <TaskBlock span={(dropAt ?? placed) as Span & { name: string }} y={y} use24={use24} />
            ) : null}

            {nowVisible ? (
              <div className={`vcal__now${lastNow.snap ? " vcal__now--snap" : ""}`} style={{ top: y(nowHour) }} aria-label={`Now, ${formatHour(nowHour, use24)}`}>
                <i />
              </div>
            ) : null}
          </div>
        </div>
        <div className="vcal__eod-spacer" aria-hidden="true" />
        </>
        )}
      </div>
      </div>
      {ghost
        ? createPortal(
            <div
              className="vcal__ghost"
              data-color={ghost.color}
              data-theme={settings.theme === "system" ? undefined : settings.theme}
              style={{ left: ghost.x, top: ghost.y, width: ghost.width }}
            >
              <div className="vcal__ghost-name">{ghost.name}</div>
              <div className="vcal__ghost-when">{ghost.when}</div>
            </div>,
            document.body,
          )
        : null}

      {planAnchor && tomorrow ? (
        <Popover anchor={planAnchor} theme={settings.theme} onClose={() => setPlanAnchor(null)} ariaLabel="Tomorrow" className="taskedit plantomorrow">
          <DayDetail day={tomorrow} use24={use24} onClose={() => setPlanAnchor(null)} />
        </Popover>
      ) : null}
    </section>
  );
}

/** Where a dragged task would land. */
function TaskBlock({ span, y, use24 }: { span: { start: number; end: number; name: string }; y: (h: number) => number; use24: boolean }) {
  return (
    <div className="vcal__event vcal__draft" style={{ top: y(span.start), height: Math.max(20, y(span.end) - y(span.start) - 2), left: 2, right: 2 }}>
      <div className="vcal__name">{span.name}</div>
      <div className="vcal__event-time">
        {formatHour(span.start, use24)} – {formatHour(span.end, use24)}
      </div>
    </div>
  );
}
