import { cookies } from "next/headers";
import { helpFromParam } from "@/lib/google/sign-in-help";
import { after } from "next/server";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Dashboard } from "@/components/Dashboard";
import { LocationSync } from "@/components/LocationSync";
import { config, features } from "@/lib/config";
import { getDashboardData } from "@/lib/dashboard-data";
import { fillTriage, messageTriageInputs } from "@/lib/llm/background-triage";
import { DAY_PARTS, partHour } from "@/lib/day-part";
import { parseLocationOverride } from "@/lib/location";
import { parseSkyPreview } from "@/lib/weather/codes";
import { redactDashboard } from "@/lib/privacy";
import { parseSettings } from "@/lib/settings";
import { storedPrefs } from "@/lib/stored-prefs";
import { PrefsCookieSync } from "@/components/PrefsCookieSync";

// Always render per-request: "now", weather and mail all move through the day.
export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: PageProps<"/">) {
  const [sp, cookieStore] = await Promise.all([searchParams, cookies()]);
  // Precedence: URL query → saved settings (this browser's cookie and the shared copy, newer
  // setting wins: lib/prefs-sync.ts) → this deployment's env config → settings.ts's own fallback.
  const prefs = await storedPrefs(cookieStore);
  const settings = parseSettings(sp, {
    dayStart: config.arcFrom,
    dayEnd: config.arcTo,
    weatherStart: config.arcFrom,
    ...prefs.stored,
  });
  const data = await getDashboardData(parseLocationOverride(sp), {
    dayStart: settings.dayStart,
    dayEnd: settings.dayEnd,
    weatherStart: settings.weatherStart,
  }, {
    noteStyle: settings.noteStyle,
    use24: settings.timeFormat === "24-hour",
    windDown: settings.windDown,
    off: settings.off,
  });
  // Once the page is out: triage any email or Waiting on thread not looked at yet, so the queue opens
  // already filled in. Only when this render has real mail (`email` live) and something is missing.
  // Slack, work and school messages too, from the text their rows already show.
  {
    const live = data.sources.email === "live";
    // Bulk mail (promotions, newsletters, automated) shows but isn't triaged, to stay in the model budget.
    const fresh = live ? data.replies.filter((r) => r.id && !r.bulk && !(r.id in data.triage)) : [];
    const freshWaiting = live ? data.waiting.filter((w) => !(w.id in data.nudges)) : [];
    const freshOthers = messageTriageInputs(data.messages).filter((o) => !(o.id in data.triage));
    // The AI turned off in this browser means no background model calls either.
    if (data.ai && (fresh.length || freshWaiting.length || freshOthers.length)) after(() => fillTriage(fresh, freshWaiting, freshOthers));
  }
  const sky = parseSkyPreview(sp) ?? (settings.skyWeather === "auto" ? null : { ...data.weather.sky, kind: settings.skyWeather });
  // Preview only: ?now=14.5 shows the page as if it were 2:30pm (greeting, scenes, curve), and ?part=golden
  // jumps to that part of today's real sun. The live clock still runs; the calendar holds at the preview hour.
  const part = DAY_PARTS.find((p) => p === sp.part);
  const previewNow = part ? partHour(part, data.weather) : Number(typeof sp.now === "string" ? sp.now : NaN);
  const previewed = Number.isFinite(previewNow) && previewNow >= 0 && previewNow < 24 ? { ...data, today: { ...data.today, nowHour: previewNow, preview: true } } : data;
  // Privacy mode: names, senders and previews are removed here, so they never reach the browser.
  const shown = settings.privacy === "on" ? redactDashboard(previewed) : previewed;
  return (
    <>
      <Dashboard
        data={sky ? { ...shown, weather: { ...shown.weather, sky } } : shown}
        settings={settings}
        connectError={helpFromParam(typeof sp.google === "string" ? sp.google : null)}
        commsPreview={sp.comms === "preview"}
        commsClear={sp.comms === "clear"}
      />
      {/* The public demo has nothing to localize, so it doesn't ask for your position. */}
      {features.google || features.todoist ? <LocationSync /> : null}
      <AutoRefresh />
      {prefs.synced ? <PrefsCookieSync stored={prefs.stored} at={prefs.at} /> : null}
    </>
  );
}
