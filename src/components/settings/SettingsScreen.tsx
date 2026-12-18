import Link from "next/link";
import { cookies, headers } from "next/headers";
import { config, features } from "@/lib/config";
import { sceneSky, skyHour } from "@/lib/day-part";
import { healthDate } from "@/lib/health";
import { parseLocationOverride, resolveLocation } from "@/lib/location";
import { MOCK_WEATHER } from "@/lib/mock-data";
import { storedPrefs } from "@/lib/stored-prefs";
import { PrefsCookieSync } from "@/components/PrefsCookieSync";
import { parseSettings, shownTheme, type DashboardSettings, type Theme } from "@/lib/settings";
import { loadAdvancedSettings, loadConnectionsSettings, loadMcpLog } from "@/lib/settings-connections";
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
import { decimalHourInZone, isoDateInZone } from "@/lib/time";
import { getWeather } from "@/lib/weather/open-meteo";
import { PrivacyControl } from "../Privacy";
import { Footline } from "../Footline";
import { WeatherScene } from "../WeatherScene";
import "../health/health.css";
import { UndoToast } from "../UndoToast";
import { AdvancedSection } from "./AdvancedSection";
import { McpCallLog } from "./McpCallLog";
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
  const prefs = await storedPrefs(await cookies());
  const stored = prefs.stored;
  const settings = parseSettings(query, { dayStart: config.arcFrom, dayEnd: config.arcTo, weatherStart: config.arcFrom, ...stored });
  const from = settingsFrom(query.from);
  // The index shows General beside the list on wide screens.
  const open = section ?? SECTIONS[0];
  const look = await lookFor(settings, query);

  const pins: Pins = {};
  for (const [key, param] of pinnedByUrl(query)) pins[key] = { param, href: withoutParam(`/settings/${open.id}`, query, param) };

  const body =
    open.id === "connections" ? (
      <div className="setp__groups">
        <ConnectionsSection
          data={await loadConnectionsSettings(settings.off, await connectionsRequest(query))}
          off={settings.off}
          googleParam={typeof query.google === "string" ? query.google : null}
          returnTo={settingsHref("connections", query, from)}
        />
        <McpCallLog log={await loadMcpLog(look.timezone, settings.timeFormat !== "24-hour")} />
      </div>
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

  const pageScene = settings.motion === "on" && settings.background === "scene";
  return (
    <div
      className={`morning morning--settings${settings.look === "clean" ? " morning--clean" : ""}${settings.surface === "glass" ? " morning--glass" : ""}${settings.motion === "off" ? " morning--still" : ""}${pageScene ? " morning--scene" : ""}`}
      data-theme={look.theme === "system" ? undefined : look.theme}
      data-palette={settings.lightPalette}
      data-lightsky={settings.lightSky}
      data-logos={settings.sourceLogos}
      data-cards={settings.cardOpacity}
      data-glass={settings.glassOpacity}
    >
      {pageScene ? <WeatherScene variant="page" sky={look.weather.sky} {...sceneSky(look.hour, look.weather, settings)} /> : null}
      {prefs.synced ? <PrefsCookieSync stored={prefs.stored} at={prefs.at} /> : null}
      <div className="dashboard-shell">
        <div className={`dashboard-content setp ${section ? "setp--detail" : "setp--index"}`}>
          <header className="health-titlebar setp__head">
            <div>
              <Link className="setp__back" href={backHref(query, from)}>
                <span aria-hidden="true">←</span> {from === "health" ? "Health" : "My day"}
              </Link>
              <h1>Settings</h1>
            </div>
          </header>
          <div className="setp__cols">
            <nav className="card setp__nav" aria-label="Settings sections">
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
            <main className="card setp__main" aria-labelledby={`setp-${open.id}`}>
              <div className="card__head setp__main-head">
                <div>
                  <Link className="setp__up" href={settingsHref(null, query, from)}>
                    <span aria-hidden="true">←</span> All settings
                  </Link>
                  <SectionHeading id={open.id}>{open.title}</SectionHeading>
                  <p className="setp__blurb">{open.blurb}</p>
                </div>
              </div>
              <div className="card__body">{body}</div>
            </main>
          </div>
          <Footline left={healthDate(look.today, { weekday: "long", month: "long", day: "numeric" })} page={from} here="settings" settings={settings} shownTheme={look.theme} />
          <UndoToast />
          <PrivacyControl on={settings.privacy === "on"} />
        </div>
      </div>
    </div>
  );
}

/**
 * The page's sky and theme, resolved exactly as Health does: today's weather (for the scene and for
 * Daylight's sunrise and sunset) at the viewer's location.
 */
async function lookFor(settings: DashboardSettings, query: Query) {
  const location = await resolveLocation(parseLocationOverride(query));
  const now = new Date();
  const hour = decimalHourInZone(now, location.timezone);
  const today = isoDateInZone(now, location.timezone);
  const needWeather = settings.theme === "timed" || (settings.motion === "on" && settings.background === "scene");
  const weather = needWeather && features.weather
    ? await getWeather(location, { from: settings.weatherStart, to: settings.dayEnd }).catch(() => MOCK_WEATHER)
    : MOCK_WEATHER;
  const theme: Theme = settings.skyTheme === "time" && settings.skyPart === "night" ? "dark" : shownTheme(settings.theme, skyHour(hour, weather, settings), weather);
  return { weather, hour, today, theme, timezone: location.timezone };
}

/** What the protection check needs from this request: its address, and whether Check again was clicked. */
async function connectionsRequest(query: Query) {
  const h = await headers();
  return { host: h.get("host"), headers: h, recheck: query.protection === "recheck" };
}
