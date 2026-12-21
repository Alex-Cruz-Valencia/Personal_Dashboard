"use client";

import { sameLayout } from "@/lib/widgets";
import { useRouter } from "next/navigation";
import { offerUndo } from "@/lib/undo";
import { readPrefs, replacePrefs, writePrefs } from "@/lib/prefs-cookie";
import { DEFAULT_SETTINGS, use24Hour, type DashboardSettings } from "@/lib/settings";
import { resetSection, sectionSettings, visibility, type SectionId, type SettingDef } from "@/lib/settings-registry";
import { EventAlertsField } from "../EventAlerts";
import { HourInput, Segmented } from "./controls";

/** A setting a URL parameter is pinning, and the same page without it. */
export type Pins = Partial<Record<keyof DashboardSettings, { param: string; href: string }>>;

/**
 * One section of the Settings page: each setting as a row (label, one-line description, control).
 * A setting that only applies when another is set stays hidden until then, with a line saying
 * what brings it back. Changes write the `dashboard_prefs` cookie, like the ⚙ menu.
 */
export function SettingsSection({
  section,
  settings,
  pins,
  hasSaved,
  resettable,
  title,
}: {
  section: SectionId;
  settings: DashboardSettings;
  pins: Pins;
  /** This browser has saved something in this section, so Reset has something to do. */
  hasSaved: boolean;
  resettable: boolean;
  title: string;
}) {
  const router = useRouter();
  const use24 = use24Hour(settings);

  const update = (patch: Partial<DashboardSettings>) => {
    writePrefs(patch);
    router.refresh();
  };

  const reset = () => {
    const { next, dropped } = resetSection(readPrefs(), section);
    replacePrefs(next);
    router.refresh();
    offerUndo(`${title} reset to defaults`, async () => {
      replacePrefs({ ...readPrefs(), ...dropped });
    });
  };

  return (
    <>
      <div className="setp__rows">
        {sectionSettings(section).map((def) => {
          const { shown, note } = visibility(def, settings);
          const id = def.kind === "custom" ? def.id : def.key;
          if (!shown) {
            return note ? (
              <p key={id} className="setp__note">
                {note}
              </p>
            ) : null;
          }
          return <Row key={id} def={def} settings={settings} pins={pins} use24={use24} update={update} />;
        })}
      </div>
      {resettable ? (
        <div className="setp__reset">
          <button type="button" className="rq__btn" onClick={reset} disabled={!hasSaved}>
            Reset {title.toLowerCase()} to defaults
          </button>
          <span className="setp__hint">
            {hasSaved ? "Applies on every device. You can undo it." : "Already on the defaults."}
            {section === "calendar" ? " Event alerts are a browser permission and stay as they are." : ""}
          </span>
        </div>
      ) : null}
    </>
  );
}

function Row({
  def,
  settings,
  pins,
  use24,
  update,
}: {
  def: SettingDef;
  settings: DashboardSettings;
  pins: Pins;
  use24: boolean;
  update: (patch: Partial<DashboardSettings>) => void;
}) {
  const id = `set-${def.kind === "custom" ? def.id : def.key}`;
  const pin = def.kind === "custom" ? (def.keys[0] ? pins[def.keys[0]] : undefined) : pins[def.key];
  return (
    <div id={id} tabIndex={-1} className="setp__row" role="group" aria-labelledby={`${id}-label`} aria-describedby={`${id}-desc`}>
      <div className="setp__text">
        <div className="setp__label" id={`${id}-label`}>
          {def.label}
          {def.pages.includes("health") ? null : <span className="setp__tag">My day</span>}
        </div>
        <p className="setp__desc" id={`${id}-desc`}>
          {def.description}
        </p>
        {pin ? (
          <p className="setp__pin">
            Set by this page&rsquo;s link (<code>?{pin.param}=</code>), so changes here won&rsquo;t show until it&rsquo;s gone.{" "}
            <a href={pin.href}>Use your saved setting</a>
          </p>
        ) : null}
      </div>
      <div className="setp__control">
        <Control def={def} settings={settings} use24={use24} update={update} />
      </div>
    </div>
  );
}

function Control({
  def,
  settings,
  use24,
  update,
}: {
  def: SettingDef;
  settings: DashboardSettings;
  use24: boolean;
  update: (patch: Partial<DashboardSettings>) => void;
}) {
  if (def.kind === "choice") {
    return (
      <Segmented
        label={def.label}
        value={String(settings[def.key])}
        options={def.options}
        wrap={def.wrap}
        preview={def.preview}
        onPick={(v) => update({ [def.key]: v } as Partial<DashboardSettings>)}
      />
    );
  }
  if (def.kind === "hour") {
    return (
      <HourInput
        label={def.label}
        value={settings[def.key]}
        min={def.min(settings)}
        max={def.max(settings)}
        use24={use24}
        onCommit={(v) => update({ [def.key]: v })}
      />
    );
  }
  if (def.id === "alerts") return <EventAlertsField bare />;
  if (def.id === "widgets") {
    const atDefault = sameLayout(settings.widgets, DEFAULT_SETTINGS.widgets);
    return (
      <div className="setp__inline">
        <span className="setp__value">{settings.widgets.length} placed</span>
        <button type="button" className="rq__btn" disabled={atDefault} onClick={() => update({ widgets: DEFAULT_SETTINGS.widgets })}>
          {atDefault ? "Default widgets" : "Reset widgets"}
        </button>
      </div>
    );
  }
  // The calendar width is dragged on My day; here it can only be read and put back.
  const atDefault = settings.split === DEFAULT_SETTINGS.split;
  return (
    <div className="setp__inline">
      <span className="setp__value">{settings.split}%</span>
      <button type="button" className="rq__btn" disabled={atDefault} onClick={() => update({ split: DEFAULT_SETTINGS.split })}>
        {atDefault ? "Default width" : `Reset to ${DEFAULT_SETTINGS.split}%`}
      </button>
    </div>
  );
}
