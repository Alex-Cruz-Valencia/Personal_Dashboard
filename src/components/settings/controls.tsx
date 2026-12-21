"use client";

import { useEffect, useState } from "react";
import { formatHour } from "@/lib/format";
import { endPreview, keepPreview, showPreview } from "@/lib/live-preview";

/**
 * The controls both the ⚙ quick menu and the Settings page use: a segmented choice and an hour
 * field. The label is the caller's (a heading in the menu, a row title on the page).
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  wrap = false,
  preview,
  onPick,
}: {
  /** The accessible name of the group. */
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  /** Long lists run onto a second line. */
  wrap?: boolean;
  /** The `.morning` attribute a hover or focus previews on the live page (`lib/live-preview.ts`). */
  preview?: "cards" | "glass";
  onPick: (value: T) => void;
}) {
  // A preview never outlives its control (the ⚙ menu closing mid-hover, a section change).
  useEffect(() => (preview ? () => endPreview(preview) : undefined), [preview]);
  return (
    <div
      className={`settings__seg${wrap ? " settings__seg--wrap" : ""}`}
      role="group"
      aria-label={label}
      onPointerLeave={preview ? () => endPreview(preview) : undefined}
      onBlur={
        preview
          ? (e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) endPreview(preview);
            }
          : undefined
      }
    >
      {options.map(([val, text]) => (
        <button
          key={val}
          type="button"
          className={`settings__seg-btn${val === value ? " is-on" : ""}`}
          aria-pressed={val === value}
          onPointerEnter={preview ? () => showPreview(preview, val) : undefined}
          onFocus={preview ? () => showPreview(preview, val) : undefined}
          onClick={() => {
            if (val === value) return;
            if (preview) keepPreview(preview, val);
            onPick(val);
          }}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/**
 * An hour-of-day field (0–24, 24 = midnight/end-of-day) with the resulting clock time beside it.
 * Commits on blur / Enter, not per keystroke.
 */
export function HourInput({
  label,
  value,
  min = 0,
  max = 24,
  use24,
  onCommit,
}: {
  label: string;
  value: number;
  /** The day must run forward at least an hour, so start and end bound each other. */
  min?: number;
  max?: number;
  use24: boolean;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  // Resync if `value` changes from outside (another field's edit clamped this one), during render.
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setDraft(String(value));
  }

  const commit = () => {
    const n = Number(draft);
    if (draft.trim() !== "" && Number.isFinite(n) && n >= min && n <= max && n !== value) {
      onCommit(n);
    } else {
      setDraft(String(value));
    }
  };

  return (
    <div className="settings__hour">
      <input
        type="number"
        min={min}
        max={max}
        step={1}
        aria-label={`${label} (hour, ${min}–${max})`}
        className="settings__number"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <span className="settings__hour-hint">{formatHour(value, use24)}</span>
    </div>
  );
}
