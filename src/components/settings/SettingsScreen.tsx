import Link from "next/link";
import { cookies } from "next/headers";
import { config, features } from "@/lib/config";
import { skyHour } from "@/lib/day-part";
import { parseLocationOverride, resolveLocation } from "@/lib/location";
import { MOCK_WEATHER } from "@/lib/mock-data";
import { parseSettings, PREFS_COOKIE, readStoredSettings, shownTheme, type DashboardSettings } from "@/lib/settings";
import { loadAdvancedSettings, loadConnectionsSettings } from "@/lib/settings-connections";
import {
  backHref,
  pinnedByUrl,
  sectionKeys,
  SECTIONS,
  settingsFrom,
  settingsHref,
  withoutParam,
  type SectionDef,
} from "@/lib/settings-registry";
import { decimalHourInZone } from "@/lib/time";
import { getWeather } from "@/lib/weather/open-meteo";
import { PrivacyControl } from "../Privacy";
import { UndoToast } from "../UndoToast";
import { AdvancedSection } from "./AdvancedSection";
import { ConnectionsSection } from "./ConnectionsSection";
import { SectionHeading } from "./SectionHeading";
import { SettingsSection, type Pins } from "./SettingsSection";

type Query = Record<string, string | string[] | undefined>;

/**
 * The Settings page (`/settings` and `/settings/<section>`): the section list on the left and the
 * open section beside it, like Linear's. On a phone `/settings` is the list alone and a section is
 * its own screen with a way back. Server-rendered from the same cookie and URL parameters as the
 * pages, so a pinned setting reads the same here as there.
 */
export async function SettingsScreen({ section, query }: { section: SectionDef | null; query: Query }) {
  const jar = await cookies();
  const stored = readStoredSettings(jar.get(PREFS_COOKIE)?.value);
  const settings = parseSettings(query, { dayStart: config.arcFrom, dayEnd: config.arcTo, weatherStart: config.arcFrom, ...stored });
  const from = settingsFrom(query.from);
  // The index shows General beside the list on wide screens.
  const open = section ?? SECTIONS[0];
  const theme = await themeFor(settings, query);

  const pins: Pins = {};
  for (const [key, param] of pinnedByUrl(query)) pins[key] = { param, href: withoutParam(`/settings/${open.id}`, query, param) };

  const body =
    open.id === "connections" ? (
      <ConnectionsSection
        data={await loadConnectionsSettings(settings.off)}
        off={settings.off}
        googleParam={typeof query.google === "string" ? query.google : null}
        returnTo={settingsHref("connections", query, from)}
      />
    ) : open.id === "advanced" ? (
      <AdvancedSection data={await loadAdvancedSettings()} />
    ) : (
      <SettingsSection
        section={open.id}
        title={open.title}
        settings={settings}
        pins={pins}
        resettable={open.resettable}
        hasSaved={sectionKeys(open.id).some((k) => k in stored)}
      />
    );

  return (
    <div
      className={`morning setp-page${settings.look === "clean" ? " morning--clean" : ""}`}
      data-theme={theme === "system" ? undefined : theme}
      data-palette={settings.lightPalette}
      data-lightsky={settings.lightSky}
    >
      <div className={`setp ${section ? "setp--detail" : "setp--index"}`}>
        <header className="setp__head">
          <Link className="setp__back" href={backHref(query, from)}>
            <span aria-hidden="true">←</span> {from === "health" ? "Health" : "My day"}
          </Link>
          <h1>Settings</h1>
        </header>
        <nav className="setp__nav" aria-label="Settings sections">
          <ul>
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <Link href={settingsHref(s.id, query, from)} aria-current={s.id === open.id ? "page" : undefined}>
                  <span className="setp__nav-title">{s.title}</span>
                  <span className="setp__nav-blurb">{s.blurb}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <main className="setp__main" aria-labelledby={`setp-${open.id}`}>
          <Link className="setp__up" href={settingsHref(null, query, from)}>
            <span aria-hidden="true">←</span> All settings
          </Link>
          <SectionHeading id={open.id}>{open.title}</SectionHeading>
          <p className="setp__blurb">{open.blurb}</p>
          {body}
        </main>
      </div>
      <UndoToast />
      <PrivacyControl on={settings.privacy === "on"} />
    </div>
  );
}

/** The theme the pages would show right now, resolved the way Health does (Daylight needs today's sun). */
async function themeFor(settings: DashboardSettings, query: Query) {
  if (settings.skyTheme === "time" && settings.skyPart === "night") return "dark";
  if (settings.theme !== "timed") return settings.theme;
  const location = await resolveLocation(parseLocationOverride(query));
  const weather = features.weather
    ? await getWeather(location, { from: settings.weatherStart, to: settings.dayEnd }).catch(() => MOCK_WEATHER)
    : MOCK_WEATHER;
  return shownTheme(settings.theme, skyHour(decimalHourInZone(new Date(), location.timezone), weather, settings), weather);
}
