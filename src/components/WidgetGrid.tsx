"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { writePrefs } from "@/lib/prefs-cookie";
import { offerUndo } from "@/lib/undo";
import { WidgetSizeContext, type WidgetSize } from "./WidgetSize";
import {
  DEFAULT_LAYOUT,
  GRID_COLUMNS,
  WIDGETS,
  addWidget,
  addable,
  canResizeTo,
  canStep,
  cellsFromPx,
  fits,
  isAvailable,
  moveTo,
  narrowSpan,
  phoneWidth,
  readingOrder,
  removeWidget,
  resizeTo,
  restoreWidget,
  rowsUsed,
  sameLayout,
  sizeName,
  startSize,
  step,
  widgetForm,
  type Placement,
  type WidgetData,
  type WidgetId,
} from "@/lib/widgets";

/**
 * Prototype (`?layout=widgets`): the cards under the top card as widgets on a fixed grid. Editing
 * (Edit layout, or press and hold a widget) shows the grid as a blueprint of cells. A widget stays
 * where it's put: dragging it shows where it would land (blocked if something's there), and nothing
 * else moves. Its edges resize it a cell at a time between its smallest useful size and its largest,
 * stopping at a neighbour. A size chip offers named sizes and nudges; "−" removes (with undo); the
 * gallery adds. Every change goes to the `dashboard_prefs` cookie.
 */

const HOLD_MS = 550;
const MOVE_SLOP = 6;
/** Extra empty rows below the widgets while editing, to move or grow into. */
const SPARE_ROWS = 4;
const EDGE_PX = 70;

type Metrics = { colPx: number; rowPx: number; gap: number };
type Gesture =
  | { kind: "move"; id: WidgetId; pageX: number; pageY: number; started: boolean }
  | { kind: "resize"; id: WidgetId; axis: "w" | "h" | "both"; pageX: number; pageY: number; w: number; h: number; before: Placement[] };
type Landing = { id: WidgetId; x: number; y: number; ok: boolean };

type WidgetContent = ReactNode;

/** The content, told its size (`useWidgetSize`) so it can switch markup by form. */
function draw(content: WidgetContent | undefined, size: WidgetSize): ReactNode {
  return <WidgetSizeContext.Provider value={size}>{content}</WidgetSizeContext.Provider>;
}

const PHONE = "(max-width: 900px)";
function subscribePhone(cb: () => void) {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
/** Phone width (the grid stacks); false on the server, so a phone may redraw once after loading. */
function usePhone(): boolean {
  return useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE).matches, () => false);
}

function sizeOf(id: WidgetId, w: number, h: number, phone: boolean): WidgetSize {
  const cols = phone ? phoneWidth(id, w) : w;
  return { w: cols, h, form: widgetForm(id, cols, h) };
}

export function WidgetGrid({
  saved,
  have,
  widgets,
}: {
  saved: Placement[];
  have: WidgetData;
  /** Each widget's content, drawn on the server, or a function of its size. */
  widgets: Partial<Record<WidgetId, WidgetContent>>;
}) {
  const phone = usePhone();
  const [layout, setLayout] = useState(saved);
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState<Landing | null>(null);
  const [resizingId, setResizingId] = useState<WidgetId | null>(null);
  const [menuFor, setMenuFor] = useState<WidgetId | null>(null);
  const [gallery, setGallery] = useState(false);
  const [unit, setUnit] = useState<Metrics | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<WidgetId, HTMLDivElement>());
  const gesture = useRef<Gesture | null>(null);
  const landing = useRef<Landing | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const frame = useRef(0);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const swallowClick = useRef(false);

  // A new server value (another tab's cookie) wins over the local one.
  const [seen, setSeen] = useState(saved);
  if (!sameLayout(seen, saved)) {
    setSeen(saved);
    setLayout(saved);
  }

  const save = (next: Placement[]) => {
    setLayout(next);
    writePrefs({ widgets: next });
  };

  const stopEditing = () => {
    setEditing(false);
    setMenuFor(null);
    setGallery(false);
  };

  // Esc closes the gallery, then the size menu, then editing.
  useEffect(() => {
    if (!editing) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      if (gallery) setGallery(false);
      else if (menuFor) setMenuFor(null);
      else stopEditing();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, gallery, menuFor]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const metrics = (): Metrics | null => {
    const grid = gridRef.current;
    if (!grid) return null;
    const cs = getComputedStyle(grid);
    const gap = parseFloat(cs.columnGap) || 0;
    const colPx = (grid.getBoundingClientRect().width - gap * (GRID_COLUMNS - 1)) / GRID_COLUMNS;
    const rowPx = parseFloat(cs.getPropertyValue("--wunit")) || 72;
    return { gap, colPx, rowPx };
  };

  /**
   * One step of a move or resize, from the pointer's distance in *page* coordinates since it started,
   * so scrolling mid-gesture (by wheel or by holding near the window's edge) keeps it under the pointer.
   * Both work from where the gesture started, never from the live layout, so nothing can feed back.
   */
  const update = () => {
    const g = gesture.current;
    const m = metrics();
    if (!g || !m) return;
    const dx = pointer.current.x + window.scrollX - g.pageX;
    const dy = pointer.current.y + window.scrollY - g.pageY;
    if (g.kind === "move") {
      if (!g.started) return;
      const el = els.current.get(g.id);
      if (el) el.style.transform = `translate(${dx}px, ${dy}px)`;
      const p = layout.find((q) => q.id === g.id);
      if (!p) return;
      const x = Math.min(GRID_COLUMNS - p.w, Math.max(0, p.x + cellsFromPx(dx, m.colPx, m.gap)));
      const y = Math.max(0, p.y + cellsFromPx(dy, m.rowPx, m.gap));
      const was = landing.current;
      if (was && was.x === x && was.y === y) return;
      const next = { id: g.id, x, y, ok: fits(layout, { x, y, w: p.w, h: p.h }, g.id) };
      landing.current = next;
      setMoving(next);
    } else {
      const w = g.axis === "h" ? g.w : g.w + cellsFromPx(dx, m.colPx, m.gap);
      const h = g.axis === "w" ? g.h : g.h + cellsFromPx(dy, m.rowPx, m.gap);
      setLayout(resizeTo(g.before, g.id, { w, h }));
    }
  };

  // While a gesture runs: scroll when the pointer rests near the top or bottom, and keep up with it.
  const tick = () => {
    const y = pointer.current.y;
    const speed = y < EDGE_PX ? -Math.ceil((EDGE_PX - y) / 6) : y > window.innerHeight - EDGE_PX ? Math.ceil((y - (window.innerHeight - EDGE_PX)) / 6) : 0;
    if (speed) {
      window.scrollBy(0, speed);
      update();
    }
    frame.current = requestAnimationFrame(tick);
  };

  const begin = (ev: ReactPointerEvent<HTMLElement>, g: Gesture) => {
    gesture.current = g;
    landing.current = null;
    pointer.current = { x: ev.clientX, y: ev.clientY };
    try {
      ev.currentTarget.setPointerCapture(ev.pointerId);
    } catch {
      // A pointer that's already gone (or a synthetic one): the gesture still runs from its events.
    }
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(tick);
  };

  const finish = (cancel: boolean) => {
    cancelAnimationFrame(frame.current);
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.kind === "resize") {
      setResizingId(null);
      if (cancel) setLayout(g.before);
      else writePrefs({ widgets: layout });
      return;
    }
    if (!g.started) return;
    const el = els.current.get(g.id);
    const target = landing.current;
    landing.current = null;
    setMoving(null);
    if (!el) return;
    const from = el.style.transform;
    el.style.transform = "";
    if (!cancel && target?.ok) save(moveTo(layout, g.id, target.x, target.y));
    // Nowhere to land: glide back to where it was.
    else if (from) el.animate([{ transform: from }, { transform: "none" }], { duration: 220, easing: "ease-out" });
  };

  /* ---- press and hold to start editing; drag to move while editing ---- */

  const onWidgetDown = (id: WidgetId) => (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0) return;
    const target = ev.target as HTMLElement;
    if (!editing) {
      if (target.closest("input, textarea, select, [contenteditable]")) return;
      hold.current = {
        x: ev.clientX,
        y: ev.clientY,
        timer: window.setTimeout(() => {
          hold.current = null;
          swallowClick.current = true;
          setEditing(true);
        }, HOLD_MS),
      };
      return;
    }
    if (target.closest("button, .widget__handle, .widget__menu")) return;
    begin(ev, { kind: "move", id, pageX: ev.clientX + window.scrollX, pageY: ev.clientY + window.scrollY, started: false });
  };

  const onPointerMove = (ev: ReactPointerEvent<HTMLElement>) => {
    if (hold.current && Math.hypot(ev.clientX - hold.current.x, ev.clientY - hold.current.y) > MOVE_SLOP) {
      window.clearTimeout(hold.current.timer);
      hold.current = null;
    }
    const g = gesture.current;
    if (!g) return;
    pointer.current = { x: ev.clientX, y: ev.clientY };
    if (g.kind === "move" && !g.started) {
      if (Math.hypot(ev.clientX + window.scrollX - g.pageX, ev.clientY + window.scrollY - g.pageY) < MOVE_SLOP) return;
      g.started = true;
      setMenuFor(null);
    }
    update();
  };

  const onWidgetUp = (cancel: boolean) => () => {
    if (hold.current) {
      window.clearTimeout(hold.current.timer);
      hold.current = null;
    }
    finish(cancel);
  };

  const startResize = (p: Placement, axis: "w" | "h" | "both") => (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    setMenuFor(null);
    setResizingId(p.id);
    begin(ev, { kind: "resize", id: p.id, axis, pageX: ev.clientX + window.scrollX, pageY: ev.clientY + window.scrollY, w: p.w, h: p.h, before: layout });
  };

  const removeOne = (p: Placement) => {
    const without = removeWidget(layout, p.id);
    save(without);
    setMenuFor(null);
    offerUndo(`Removed ${WIDGETS[p.id].name}`, async () => save(restoreWidget(without, p)));
  };

  const openGallery = () => {
    setMenuFor(null);
    setUnit(metrics());
    setGallery(true);
  };

  const toAdd = addable(layout, have);
  const shown = readingOrder(layout).filter((p) => isAvailable(p.id, have) && widgets[p.id]);
  const rows = Math.max(1, rowsUsed(shown) + (editing ? SPARE_ROWS : 0));
  const place = (x: number, y: number, w: number, h: number): CSSProperties => ({ gridColumn: `${x + 1} / span ${w}`, gridRow: `${y + 1} / span ${h}` });
  const movingSize = moving ? layout.find((p) => p.id === moving.id) : null;

  return (
    <div className={`wgrid-wrap${editing ? " wgrid-wrap--editing" : ""}`}>
      <div className="wgrid__bar">
        {editing ? (
          <>
            <span className="wgrid__mode">
              <strong>Editing layout</strong>
              <span>Drag a widget onto free cells · drag an edge to resize</span>
            </span>
            <button type="button" className="rq__btn" disabled={!toAdd.length} onClick={openGallery}>
              + Add widget
            </button>
            <button type="button" className="rq__btn" disabled={sameLayout(layout, DEFAULT_LAYOUT)} onClick={() => save(DEFAULT_LAYOUT)}>
              Reset
            </button>
            <button type="button" className="rq__btn rq__btn--primary" onClick={stopEditing}>
              Done
            </button>
          </>
        ) : (
          <button type="button" className="wgrid__edit" onClick={() => setEditing(true)} title="Or press and hold any widget">
            Edit layout
          </button>
        )}
      </div>

      <div
        ref={gridRef}
        className={`wgrid${resizingId ? " wgrid--resizing" : ""}${moving ? " wgrid--moving" : ""}`}
        style={{ "--rows": rows } as CSSProperties}
        onClickCapture={(ev) => {
          // The click that ends a press-and-hold shouldn't also open what was under the finger.
          if (swallowClick.current) {
            swallowClick.current = false;
            ev.stopPropagation();
            ev.preventDefault();
          }
        }}
      >
        {/* The blueprint: every cell a widget can sit on. A click on an empty one ends editing. */}
        {editing
          ? Array.from({ length: rows * GRID_COLUMNS }, (_, i) => (
              <div key={`c${i}`} className="wgrid__cell" aria-hidden="true" style={place(i % GRID_COLUMNS, Math.floor(i / GRID_COLUMNS), 1, 1)} onClick={stopEditing} />
            ))
          : null}
        {moving && movingSize ? (
          <div className={`wgrid__drop${moving.ok ? "" : " wgrid__drop--blocked"}`} aria-hidden="true" style={place(moving.x, moving.y, movingSize.w, movingSize.h)} />
        ) : null}
        {shown.length === 0 ? (
          <div className="wgrid__empty" style={place(0, 0, GRID_COLUMNS, 2)}>
            <p>No widgets here.</p>
            <button type="button" className="rq__btn rq__btn--primary" onClick={() => { setEditing(true); openGallery(); }} disabled={!toAdd.length}>
              + Add widget
            </button>
          </div>
        ) : null}
        {shown.map((p) => {
          const spec = WIDGETS[p.id];
          const named = sizeName(p.id, p.w, p.h);
          const size = sizeOf(p.id, p.w, p.h, phone);
          return (
            <div
              key={p.id}
              ref={(el) => {
                if (el) els.current.set(p.id, el);
                else els.current.delete(p.id);
              }}
              className={`widget${moving?.id === p.id ? " widget--moving" : ""}${resizingId === p.id ? " widget--resizing" : ""}${menuFor === p.id ? " widget--menu" : ""}`}
              data-widget={p.id}
              data-w={size.w}
              data-h={p.h}
              data-form={size.form.join(" ")}
              style={{ ...place(p.x, p.y, p.w, p.h), "--wn": narrowSpan(p.w, p.id), "--h": p.h } as CSSProperties}
              onPointerDown={onWidgetDown(p.id)}
              onPointerMove={onPointerMove}
              onPointerUp={onWidgetUp(false)}
              onPointerCancel={onWidgetUp(true)}
              onContextMenu={(ev) => {
                if (editing) ev.preventDefault();
              }}
            >
              {draw(widgets[p.id], size)}
              {editing ? (
                <>
                  <button type="button" className="widget__remove" aria-label={`Remove ${spec.name}`} title="Remove" onClick={() => removeOne(p)}>
                    <span aria-hidden="true">−</span>
                  </button>
                  <button
                    type="button"
                    className="widget__chip"
                    aria-expanded={menuFor === p.id}
                    aria-label={`${spec.name}, ${named ?? "custom size"}, ${p.w} by ${p.h}. Change size or position`}
                    onClick={() => setMenuFor(menuFor === p.id ? null : p.id)}
                  >
                    {named ?? "Custom"} · {p.w}×{p.h}
                  </button>
                  {menuFor === p.id ? <SizeMenu layout={layout} p={p} onChange={save} onClose={() => setMenuFor(null)} /> : null}
                  {(["w", "h", "both"] as const).map((axis) => (
                    <div
                      key={axis}
                      className={`widget__handle widget__handle--${axis}`}
                      aria-hidden="true"
                      title={axis === "w" ? "Drag to change the width" : axis === "h" ? "Drag to change the height" : "Drag to resize"}
                      onPointerDown={startResize(p, axis)}
                      onPointerMove={onPointerMove}
                      onPointerUp={() => finish(false)}
                      onPointerCancel={() => finish(true)}
                    />
                  ))}
                </>
              ) : null}
            </div>
          );
        })}
      </div>

      {gallery ? (
        <Gallery
          ids={toAdd}
          widgets={widgets}
          unit={unit}
          onAdd={(id, size) => {
            save(addWidget(layout, id, size));
            setGallery(false);
            requestAnimationFrame(() => els.current.get(id)?.scrollIntoView({ behavior: "smooth", block: "center" }));
          }}
          onClose={() => setGallery(false)}
        />
      ) : null}
    </div>
  );
}

function SizeMenu({ layout, p, onChange, onClose }: { layout: Placement[]; p: Placement; onChange: (next: Placement[]) => void; onClose: () => void }) {
  const spec = WIDGETS[p.id];
  return (
    <div className="widget__menu" role="dialog" aria-label={`${spec.name} size and position`}>
      <div className="widget__menu-head">
        <strong>{spec.name}</strong>
        <button type="button" className="widget__x" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="widget__presets" role="group" aria-label="Sizes">
        {spec.presets.map((s) => {
          const on = s.w === p.w && s.h === p.h;
          const room = on || canResizeTo(layout, p.id, s);
          return (
            <button
              key={s.name}
              type="button"
              className={`widget__preset${on ? " widget__preset--on" : ""}`}
              aria-pressed={on}
              disabled={!room}
              title={room ? `${s.w}×${s.h}` : "Not enough free cells here"}
              onClick={() => onChange(resizeTo(layout, p.id, s))}
            >
              <PresetIcon w={s.w} h={s.h} />
              <span>{s.name}</span>
            </button>
          );
        })}
      </div>
      <Stepper label="Width" axis="w" layout={layout} p={p} onChange={onChange} />
      <Stepper label="Height" axis="h" layout={layout} p={p} onChange={onChange} />
      <p className="widget__note">
        Smallest {spec.min.w}×{spec.min.h} · largest {spec.max.w}×{spec.max.h}. It stops at a neighbour.
      </p>
      <div className="widget__nudge" role="group" aria-label="Move one cell">
        <span className="widget__stepper-label">Move</span>
        {([["←", -1, 0, "left"], ["↑", 0, -1, "up"], ["↓", 0, 1, "down"], ["→", 1, 0, "right"]] as const).map(([glyph, dx, dy, word]) => {
          const next = moveTo(layout, p.id, p.x + dx, p.y + dy);
          return (
            <button key={word} type="button" className="widget__btn" aria-label={`Move ${word}`} disabled={next === layout} onClick={() => onChange(next)}>
              {glyph}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Stepper({ label, axis, layout, p, onChange }: { label: string; axis: "w" | "h"; layout: Placement[]; p: Placement; onChange: (next: Placement[]) => void }) {
  const unit = axis === "w" ? "columns" : "rows";
  return (
    <div className={`widget__stepper widget__stepper--${axis}`} role="group" aria-label={label}>
      <span className="widget__stepper-label">{label}</span>
      <button type="button" className="widget__btn" aria-label={`${label} smaller`} disabled={!canStep(layout, p.id, axis, -1)} onClick={() => onChange(step(layout, p.id, axis, -1))}>
        −
      </button>
      <span className="widget__stepper-value">
        {p[axis]} <small>{unit}</small>
      </span>
      <button type="button" className="widget__btn" aria-label={`${label} bigger`} disabled={!canStep(layout, p.id, axis, 1)} onClick={() => onChange(step(layout, p.id, axis, 1))}>
        +
      </button>
    </div>
  );
}

/** A tiny outline of the size's shape, the way a phone's gallery hints at Small / Medium / Large. */
function PresetIcon({ w, h }: { w: number; h: number }) {
  const k = 22 / Math.max(w, h * 1.1);
  return (
    <svg className="widget__preset-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <rect x={(24 - w * k) / 2} y={(24 - h * k * 1.1) / 2} width={w * k} height={h * k * 1.1} rx="2.5" />
    </svg>
  );
}

function Gallery({
  ids,
  widgets,
  unit,
  onAdd,
  onClose,
}: {
  ids: WidgetId[];
  widgets: Partial<Record<WidgetId, WidgetContent>>;
  unit: Metrics | null;
  onAdd: (id: WidgetId, size: { w: number; h: number }) => void;
  onClose: () => void;
}) {
  const [pick, setPick] = useState<WidgetId | null>(ids[0] ?? null);
  const [size, setSize] = useState(() => (ids[0] ? startSize(ids[0]) : { w: 2, h: 2 }));
  if (!pick) return null;
  const spec = WIDGETS[pick];
  const u = unit ?? { colPx: 80, rowPx: 72, gap: 18 };
  // The preview is the real widget at its real size, scaled down to fit the panel.
  const pw = size.w * u.colPx + (size.w - 1) * u.gap;
  const ph = size.h * u.rowPx + (size.h - 1) * u.gap;
  const scale = Math.min(1, 420 / pw, 300 / ph);
  const shown = sizeOf(pick, size.w, size.h, false);
  return (
    <div className="wgal" role="presentation" onClick={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className="wgal__sheet card" role="dialog" aria-modal="true" aria-label="Add a widget">
        <div className="wgal__head">
          <h2 className="card__title">Add a widget</h2>
          <button type="button" className="widget__x" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="wgal__body">
          <ul className="wgal__list">
            {ids.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  className={`wgal__item${pick === id ? " wgal__item--on" : ""}`}
                  aria-pressed={pick === id}
                  onClick={() => {
                    setPick(id);
                    setSize(startSize(id));
                  }}
                >
                  <strong>{WIDGETS[id].name}</strong>
                  <span>{WIDGETS[id].blurb}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="wgal__preview">
            <div className="wgal__stage" style={{ width: pw * scale, height: ph * scale }}>
              <div className="widget wgal__widget" data-w={shown.w} data-h={size.h} data-form={shown.form.join(" ")} inert style={{ width: pw, height: ph, transform: `scale(${scale})` }}>
                {draw(widgets[pick], shown)}
              </div>
            </div>
            <div className="widget__presets" role="group" aria-label="Size">
              {spec.presets.map((s) => {
                const on = s.w === size.w && s.h === size.h;
                return (
                  <button key={s.name} type="button" className={`widget__preset${on ? " widget__preset--on" : ""}`} aria-pressed={on} onClick={() => setSize({ w: s.w, h: s.h })}>
                    <PresetIcon w={s.w} h={s.h} />
                    <span>{s.name}</span>
                  </button>
                );
              })}
            </div>
            <p className="widget__note">It goes in the first free spot that fits; drag it from there.</p>
            <button type="button" className="rq__btn rq__btn--primary wgal__add" onClick={() => onAdd(pick, size)}>
              Add {spec.name}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
