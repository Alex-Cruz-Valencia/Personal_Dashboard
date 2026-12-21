import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { HealthDashboard } from "@/components/health/HealthDashboard";
import { HealthPrivate } from "@/components/health/HealthPrivate";
import { PrivacyControl } from "@/components/Privacy";
import { Footline } from "@/components/Footline";
import { UndoToast } from "@/components/UndoToast";
import { WeatherScene } from "@/components/WeatherScene";
import { AutoRefresh } from "@/components/AutoRefresh";
import { config, features } from "@/lib/config";
import { sceneSky, skyHour } from "@/lib/day-part";
import { healthDate } from "@/lib/health";
import { parseLocationOverride, resolveLocation } from "@/lib/location";
import { MOCK_WEATHER } from "@/lib/mock-data";
import { parseSettings, shownTheme } from "@/lib/settings";
import { storedPrefs } from "@/lib/stored-prefs";
import { PrefsCookieSync } from "@/components/PrefsCookieSync";
import { decimalHourInZone, isoDateInZone } from "@/lib/time";
import { getWeather } from "@/lib/weather/open-meteo";
import { getFatSecretNutrition } from "@/lib/fatsecret/data";
import { getHevyTraining } from "@/lib/hevy/data";
import { healthPrivateSummary } from "@/lib/privacy";
import { recordHealthReads } from "@/lib/connection-record";
import { syncKeys } from "@/lib/keys/store";

export const metadata: Metadata = { title: "Health · Personal Dashboard", description: "Training, recovery, daily energy, and a little space to check in with yourself." };
export const dynamic = "force-dynamic";

export default async function HealthPage({ searchParams }: PageProps<"/health">) {
  const [sp, cookieStore] = await Promise.all([searchParams, cookies(), syncKeys()]);
  if (!features.health) notFound();
  const prefs = await storedPrefs(cookieStore);
  const settings = parseSettings(sp, {
    dayStart: config.arcFrom, dayEnd: config.arcTo, weatherStart: config.arcFrom,
    ...prefs.stored,
  });
  // Reuse location and appearance without fetching unrelated tasks, mail, or AI summaries.
  const location = await resolveLocation(parseLocationOverride(sp));
  const now = new Date();
  const today = isoDateInZone(now, location.timezone);
  const hour = decimalHourInZone(now, location.timezone);
  const [weather, training, nutrition] = await Promise.all([
    features.weather ? getWeather(location, { from: settings.weatherStart, to: settings.dayEnd }).catch(() => MOCK_WEATHER) : MOCK_WEATHER,
    getHevyTraining(today, location.timezone),
    getFatSecretNutrition(today),
  ]);
  // For Settings → Connections ("Synced 4 min ago"): what this render saw, never the data itself.
  recordHealthReads(training, nutrition);
  const theme = settings.skyTheme === "time" && settings.skyPart === "night" ? "dark" : shownTheme(settings.theme, skyHour(hour, weather, settings), weather);
  const pageScene = settings.motion === "on" && settings.background === "scene";
  const privacy = settings.privacy === "on";
  return <div className={`morning morning--health${settings.look === "clean" ? " morning--clean" : ""}${settings.surface === "glass" ? " morning--glass" : ""}${settings.motion === "off" ? " morning--still" : ""}${pageScene ? " morning--scene" : ""}`} data-theme={theme === "system" ? undefined : theme} data-palette={settings.lightPalette} data-lightsky={settings.lightSky} data-cards={settings.cardOpacity} data-glass={settings.glassOpacity}>
    {pageScene ? <WeatherScene variant="page" sky={weather.sky} {...sceneSky(hour, weather, settings)} /> : null}
    <div className="dashboard-shell">
    <div className="dashboard-content">
    {/* Privacy mode: only counts reach the browser, never the workouts, meals or check-ins. */}
    {privacy ? <HealthPrivate today={today} summary={healthPrivateSummary(training, nutrition, today)} /> : <HealthDashboard key={today} today={today} timezone={location.timezone} training={training} nutrition={nutrition} />}
    <Footline left={healthDate(today, { weekday: "long", month: "long", day: "numeric" })} page="health" settings={settings} shownTheme={theme} />
    <AutoRefresh />
    <UndoToast />
    <PrivacyControl on={privacy} />
    </div>
    </div>
    {prefs.synced ? <PrefsCookieSync stored={prefs.stored} at={prefs.at} /> : null}
  </div>;
}
