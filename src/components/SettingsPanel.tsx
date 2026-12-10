"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatHour } from "@/lib/format";
import {
  use24Hour,
  type Background,
  type CardOpacity,
  type GlassOpacity,
  type LightPalette,
  type LightSky,
  type Look,
  type DashboardSettings,
  type Density,
  type CalLook,
  type NoteStyle,
  type PastEvents,
  type SkyPart,
  type SkyTheme,
  type SkyWeather,
  type SourceLogos,
  type TopRow,
  type Motion,
  type Surface,
  type Theme,
  type ThemeChoice,
  type TimeFormat,
} from "@/lib/settings";
import { EventAlertsField } from "./EventAlerts";
import { writePrefs } from "@/lib/prefs-cookie";
import { Popover } from "./Popover";

/**
 * The Appearance / Behavior knobs, as an in-app panel. Each change writes the
 * `dashboard_prefs` cookie and re-renders the server tree so the choice sticks
 * across visits (URL query params still win when present — see `settings.ts`).
 */
export function SettingsPanel({ settings, shownTheme }: { settings: DashboardSettings; shownTheme: Theme }) {
  const router = useRouter();
  const btnRef = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  // Called unconditionally, at the top — its name makes ESLint's
  // rules-of-hooks treat it as a hook even though it's a plain function, so
  // it can't be called from inside the conditionally-rendered popover below.
  const use24 = use24Hour(settings);

  const toggle = () => {
    setAnchor((a) => (a ? null : (btnRef.current?.getBoundingClientRect() ?? null)));
  };

  const update = (patch: Partial<DashboardSettings>) => {
    writePrefs(patch);
    router.refresh();
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="settings__trigger"
        aria-label="Display settings"
        aria-expanded={anchor != null}
        onClick={toggle}
      >
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Zm7.4-2.9 2 1.5-2 3.5-2.3-.9a7.6 7.6 0 0 1-1.4.8l-.4 2.4h-4l-.4-2.4a7.6 7.6 0 0 1-1.4-.8l-2.3.9-2-3.5 2-1.5a7.7 7.7 0 0 1 0-1.6l-2-1.5 2-3.5 2.3.9a7.6 7.6 0 0 1 1.4-.8l.4-2.4h4l.4 2.4c.5.2 1 .5 1.4.8l2.3-.9 2 3.5-2 1.5a7.7 7.7 0 0 1 0 1.6Z"
          />
        </svg>
      </button>

      {anchor ? (
        <Popover
          anchor={anchor}
          theme={shownTheme}
          onClose={() => setAnchor(null)}
          className="settings"
          ariaLabel="Display settings"
        >
          <Segmented<"off" | "on">
            label="Privacy (⇧P)"
            value={settings.privacy}
            options={[
              ["off", "Off"],
              ["on", "Hide details"],
            ]}
            onPick={(privacy) => update({ privacy })}
          />
          <Segmented<ThemeChoice>
            label="Appearance"
            value={settings.theme}
            options={[
              ["light", "Light"],
              ["dark", "Dark"],
              ["system", "System"],
              ["timed", "Daylight"],
            ]}
            onPick={(theme) => update({ theme })}
          />
          <Segmented<LightPalette>
            label="Light palette"
            value={settings.lightPalette}
            options={[
              ["daylight", "Clean daylight"],
              ["clay", "Desert clay"],
            ]}
            onPick={(lightPalette) => update({ lightPalette })}
          />
          <Segmented<Look>
            label="Style"
            value={settings.look}
            options={[
              ["cards", "Cards"],
              ["clean", "Clean"],
            ]}
            onPick={(look) => update({ look })}
          />
          <Segmented<CalLook>
            label="Calendar"
            value={settings.calLook}
            options={[
              ["dashboard", "Dashboard"],
              ["google", "Google"],
            ]}
            onPick={(calLook) => update({ calLook })}
          />
          <Segmented<SourceLogos>
            label="Source logos"
            value={settings.sourceLogos}
            options={[
              ["color", "On"],
              ["off", "Off"],
            ]}
            onPick={(sourceLogos) => update({ sourceLogos })}
          />
          <Segmented<Surface>
            label="Surfaces"
            value={settings.surface}
            options={[
              ["glass", "Glass"],
              ["solid", "Solid"],
            ]}
            onPick={(surface) => update({ surface })}
          />
          <Segmented<Motion>
            label="Motion"
            value={settings.motion}
            options={[
              ["on", "Ambient"],
              ["off", "Still"],
            ]}
            onPick={(motion) => update({ motion })}
          />
          <Segmented<Background>
            label="Background"
            value={settings.background}
            options={[
              ["scene", "Scene"],
              ["plain", "Plain"],
            ]}
            onPick={(background) => update({ background })}
          />
          {/* Glass keeps its own pick (it always has a backdrop to show); Solid only shows it over the
              page scene, since Plain or Still leaves nothing to see through. */}
          {settings.surface === "glass" ? (
            <Segmented<GlassOpacity>
              label="Card opacity"
              value={settings.glassOpacity}
              options={[
                ["clear", "Clear"],
                ["frosted", "Frosted"],
                ["milky", "Milky"],
                ["solid", "Solid"],
              ]}
              onPick={(glassOpacity) => update({ glassOpacity })}
            />
          ) : settings.background === "scene" && settings.motion === "on" ? (
            <Segmented<CardOpacity>
              label="Card opacity"
              value={settings.cardOpacity}
              options={[
                ["solid", "Solid"],
                ["subtle", "Subtle"],
                ["sheer", "Sheer"],
                ["frosted", "Frosted"],
              ]}
              onPick={(cardOpacity) => update({ cardOpacity })}
            />
          ) : null}
          <Segmented<SkyTheme>
            label="Sky"
            value={settings.skyTheme}
            options={[
              ["time", "Time of day"],
              ["plain", "Plain"],
            ]}
            onPick={(skyTheme) => update({ skyTheme })}
          />
          {settings.skyTheme === "time" ? (
            <Segmented<LightSky>
              label="Light sky"
              value={settings.lightSky}
              options={[
                ["blue", "Pale blue"],
                ["cream", "Cream"],
              ]}
              onPick={(lightSky) => update({ lightSky })}
            />
          ) : null}
          {settings.skyTheme === "time" ? (
            <Segmented<SkyPart>
              label="Sky time"
              value={settings.skyPart}
              wrap
              options={[
                ["auto", "Auto"],
                ["dawn", "Dawn"],
                ["morning", "Morning"],
                ["noon", "Noon"],
                ["afternoon", "Afternoon"],
                ["golden", "Golden"],
                ["dusk", "Dusk"],
                ["night", "Night"],
              ]}
              onPick={(skyPart) => update({ skyPart })}
            />
          ) : null}
          <Segmented<SkyWeather>
            label="Sky weather"
            value={settings.skyWeather}
            wrap
            options={[
              ["auto", "Auto"],
              ["clear", "Clear"],
              ["drizzle", "Drizzle"],
              ["rain", "Rain"],
              ["storm", "Storm"],
              ["snow", "Snow"],
            ]}
            onPick={(skyWeather) => update({ skyWeather })}
          />
          <Segmented<PastEvents>
            label="Past events"
            value={settings.pastEvents}
            options={[
              ["hide", "Tuck away"],
              ["show", "Show"],
            ]}
            onPick={(pastEvents) => update({ pastEvents })}
          />
          <Segmented<TopRow>
            label="Top row"
            value={settings.topRow}
            options={[
              ["unified", "Curve"],
              ["simple", "Simple"],
              ["brief", "Brief"],
              ["classic", "Classic"],
            ]}
            onPick={(topRow) => update({ topRow })}
          />
          <Segmented<NoteStyle>
            label="Day note"
            value={settings.noteStyle}
            options={[
              ["timely", "Timely"],
              ["gentle", "Gentle"],
              ["plain", "Plain"],
            ]}
            onPick={(noteStyle) => update({ noteStyle })}
          />
          <Segmented<Density>
            label="Density"
            value={settings.density}
            options={[
              ["comfortable", "Comfortable"],
              ["focused", "Focused"],
            ]}
            onPick={(density) => update({ density })}
          />
          <Segmented<TimeFormat>
            label="Time"
            value={settings.timeFormat}
            options={[
              ["12-hour", "12-hour"],
              ["24-hour", "24-hour"],
            ]}
            onPick={(timeFormat) => update({ timeFormat })}
          />

          <EventAlertsField />
          <div className="settings__row2">
            <HourField
              label="Day starts"
              value={settings.dayStart}
              max={settings.dayEnd - 1}
              use24={use24}
              onCommit={(dayStart) => update({ dayStart })}
            />
            <HourField
              label="Day ends"
              value={settings.dayEnd}
              min={settings.dayStart + 1}
              use24={use24}
              onCommit={(dayEnd) => update({ dayEnd })}
            />
          </div>
          <div className="settings__row2">
            <HourField
              label="Weather starts"
              value={settings.weatherStart}
              use24={use24}
              onCommit={(weatherStart) => update({ weatherStart })}
            />
            <HourField
              label="Wind down at"
              value={settings.windDown}
              use24={use24}
              onCommit={(windDown) => update({ windDown })}
            />
          </div>
        </Popover>
      ) : null}
    </>
  );
}

/**
 * An hour-of-day field (0–24, 24 = midnight/end-of-day) with the resulting
 * clock time shown alongside so a bare integer isn't the only feedback.
 * Commits on blur / Enter, not per keystroke.
 */
function HourField({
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
  // Resync if `value` changes from outside this field (e.g. another field's
  // edit clamped this one — see weatherStart in settings.ts). Adjusting
  // state during render, not an effect, per React's own pattern for this.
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
    <div className="settings__field">
      <div className="settings__label">{label}</div>
      <div className="settings__hour">
        <input
          type="number"
          min={min}
          max={max}
          step={1}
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
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  wrap = false,
  onPick,
}: {
  label: string;
  value: T;
  options: [T, string][];
  /** Long lists run onto a second line. */
  wrap?: boolean;
  onPick: (value: T) => void;
}) {
  return (
    <div className="settings__field">
      <div className="settings__label">{label}</div>
      <div className={`settings__seg${wrap ? " settings__seg--wrap" : ""}`} role="group" aria-label={label}>
        {options.map(([val, text]) => (
          <button
            key={val}
            type="button"
            className={`settings__seg-btn${val === value ? " is-on" : ""}`}
            aria-pressed={val === value}
            onClick={() => val !== value && onPick(val)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
