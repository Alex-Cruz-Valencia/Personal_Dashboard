import { Fragment } from "react";
import { DemoBanner, SetupHint } from "./SetupHint";
import { setupStage } from "@/lib/setup-stage";
import { shownTheme, use24Hour, type DashboardSettings, type ShownSettings } from "@/lib/settings";
import { footLeft, footRight } from "@/lib/format";
import { sceneSky, skyHour } from "@/lib/day-part";
import type { DashboardData } from "@/lib/types";
import { reviewMode, reviewTasks } from "@/lib/day-review";
import { slippedTasks } from "@/lib/weekly-review";
import { MOCK_TODAY } from "@/lib/mock-data";
import { AttentionStrip } from "./AttentionStrip";
import { AtRiskChip } from "./AtRisk";
import { deadlineRisk, freeMinutesByDay } from "@/lib/deadline-risk";
import { CalendarAlerts, MessagesStrip, OverdueChip } from "./MessagesStrip";
import { attachTriage, CHANNELS, fromReplies, previewMessages } from "@/lib/messages";
import { redactMessage } from "@/lib/privacy";
import { SkyTint } from "./SkyTint";
import { SplitColumns } from "./SplitColumns";
import { ClarifySwap } from "./ClarifySwap";
import { ClockCard } from "./ClockCard";
import { DayCalendar } from "./DayCalendar";
import { FocusProvider } from "./Focus";
import { EventAlerts } from "./EventAlerts";
import { TabTitle } from "./TabTitle";
import { EventDetailProvider } from "./EventDetail";
import { Footline } from "./Footline";
import { AmbientClock } from "./Ambient";
import { glanceSource } from "@/lib/ambient-glance";
import { SinceLastLook } from "./SinceLastLook";
import { HelloCard } from "./HelloCard";
import { TaskDetailProvider } from "./TaskDetail";
import { ReviewPrompt } from "./ReviewPrompt";
import { WeeklyPrompt } from "./WeeklyPrompt";
import { cardError, SourceNotice } from "./SourceNotice";
import type { GoogleErrorHelp } from "@/lib/google/sign-in-help";
import { TaskList } from "./TaskList";
import { HighlightProvider } from "./Highlight";
import { NO_HIGHLIGHTS } from "@/lib/highlight";
import { TopUnified } from "./TopUnified";
import { UndoToast } from "./UndoToast";
import { WeatherCard } from "./WeatherCard";
import { WeatherScene } from "./WeatherScene";
import { WeekStrip } from "./WeekStrip";
import { WidgetGrid } from "./WidgetGrid";
import { CalendarWidget } from "./CalendarWidget";
import { FocusGlance, InboxGlance, NextUpGlance, WeatherGlance } from "./GlanceWidgets";
import { PrivacyControl, PrivacyProvider } from "./Privacy";

interface DashboardProps {
  data: DashboardData;
  settings: DashboardSettings;
  /** Coming back from a Google sign-in that didn't work. */
  /** The Google sign-in that just failed, in words (from `?google=error:<code>`). */
  connectError?: GoogleErrorHelp | null;
  /** `?comms=preview`: Messages with sample Slack, work and school rows, before Composio is set up. */
  commsPreview?: boolean;
  /** `?comms=clear`: Messages as it looks with nothing waiting, without touching a real message. */
  commsClear?: boolean;
}

/**
 * The full morning view. Layout and class names mirror the Claude Design
 * source exactly — see `globals.css` for the ported stylesheet.
 */
export function Dashboard({ data, settings: chosen, connectError = null, commsPreview = false, commsClear = false }: DashboardProps) {
  // Messages replaces "Needs attention" once Composio is set up; `?comms=preview` shows it with sample rows,
  // `?comms=clear` with none (its rows are only left out of this render; nothing is archived or marked read).
  const comms = data.comms || commsPreview || commsClear;
  // A calendar made only of read-only links (ICAL_URLS) can't take drops or edits.
  const calendarWritable = data.sources.calendar === "live" && data.calendarWritable !== false;
  // "timed" resolves to light or dark by the sun for this render; AutoRefresh's
  // minute re-render flips it at sunrise / sunset. The panel still sees the choice.
  // Picking Night under ⚙ Sky time always shows the dark page, since that's what the night sky is made for.
  const nightPicked = chosen.skyTheme === "time" && chosen.skyPart === "night";
  const settings: ShownSettings = { ...chosen, theme: nightPicked ? "dark" : shownTheme(chosen.theme, skyHour(data.today.nowHour, data.weather, chosen), data.weather) };
  const frozen = data.today.iso === MOCK_TODAY.iso && data.today.nowHour === MOCK_TODAY.nowHour;
  const use24 = use24Hour(settings);
  // The weather scene across the whole page (cards turn frosted so it shows through).
  const scene = sceneSky(data.today.nowHour, data.weather, settings);
  const review = reviewMode(data.today.nowHour, settings.windDown);
  const tomorrow = data.week?.find((d) => d.iso > data.today.iso) ?? null;
  const pageScene = settings.motion === "on" && settings.background === "scene";
  // Privacy mode: `data` is already redacted on the server (page.tsx); here nothing opens details or writes a placeholder back.
  const privacy = chosen.privacy === "on";
  const messageList = commsClear
    ? []
    : [
        ...attachTriage([...data.messages, ...(data.sources.email === "live" ? fromReplies(data.replies) : [])], data.triage),
        ...(!commsPreview || data.comms ? [] : privacy ? previewMessages().map(redactMessage) : previewMessages()),
      ];
  const waitingList = commsClear ? [] : data.waiting;
  // The all-clear names the channels that were read; a preview without Composio stands in all four.
  const channels = (commsPreview || commsClear) && !data.comms ? CHANNELS.map((c) => c.id) : data.channels;
  // A failed source shows why, never sample rows that look like yours; one that isn't set up has no card.
  const stage = setupStage(data.sources, data.demo ?? null);
  // Deadlines at risk: today's list plus the deadline read. Free time counts only with a live calendar.
  const risks =
    data.sources.tasks === "live"
      ? deadlineRisk([...data.tasks, ...(data.deadlineTasks ?? [])], {
          todayIso: data.today.iso,
          free:
            data.sources.calendar === "live"
              ? freeMinutesByDay({
                  todayIso: data.today.iso,
                  nowHour: data.today.nowHour,
                  agenda: data.agenda,
                  week: data.week,
                  dayStart: settings.dayStart,
                  windDown: settings.windDown,
                })
              : undefined,
        })
      : [];
  // A failed read with a last good copy (`lib/last-good.ts`) shows that copy, labeled "As of …".
  const calAsOf = data.sources.calendar === "mock" ? data.asOf?.calendar ?? null : null;
  const tasksAsOf = data.sources.tasks === "mock" ? data.asOf?.tasks ?? null : null;
  const calShown = data.sources.calendar === "mock" && !calAsOf ? [] : data.agenda;
  const tasksShown = data.sources.tasks === "mock" && !tasksAsOf ? [] : data.tasks;
  const calendarCard = (
    <DayCalendar
      headExtra={comms && data.sources.calendar === "live" ? <CalendarAlerts agenda={data.agenda} okShared={data.okConflicts} nowHour={data.today.nowHour} todayIso={data.today.iso} theme={settings.theme} use24={use24} /> : null}
      agenda={calShown}
      error={data.sources.calendar === "mock" ? cardError(data.issues, "Today's calendar") : null}
      asOf={calAsOf}
      allDay={data.allDay}
      arc={data.arc}
      today={data.today}
      settings={settings}
      frozen={frozen || data.today.preview === true}
      editable={calendarWritable && !privacy}
      source={data.sources.calendar}
      reconnect={data.googleReconnect}
      googleMark={data.googleCalendar !== false}
      tomorrow={tomorrow}
      sunset={data.weather.sunset}
      forecast={data.weather.tomorrow}
    />
  );
  const taskCard = (
    <TaskList headExtra={comms && data.sources.tasks === "live" ? <span className="card__alerts"><OverdueChip tasks={data.tasks} /><AtRiskChip risks={risks} theme={settings.theme} /></span> : null} risks={risks} tasks={tasksShown} error={data.sources.tasks === "mock" ? cardError(data.issues, "Today's tasks") : null} asOf={tasksAsOf} timezone={data.today.timezone} settings={settings} source={data.sources.tasks} ai={data.ai && !privacy} clarifyCount={privacy ? null : data.clarifyCount} todayIso={data.today.iso} nowHour={data.today.nowHour} tomorrow={tomorrow} forecast={data.weather.tomorrow} week={data.week} agenda={data.agenda} canPlan={calendarWritable && !privacy} doneToday={data.doneToday} calendarLive={data.sources.calendar === "live"} />
  );
  return (
    <PrivacyProvider on={privacy}>
    <HighlightProvider value={{ todayIso: data.today.iso, highlights: data.highlights ?? NO_HIGHLIGHTS, enabled: data.sources.tasks === "live" && !privacy }}>
    <FocusProvider nowHour={data.today.nowHour} hideName={privacy}>
    <EventDetailProvider
      use24={use24}
      theme={settings.theme}
      todayIso={data.today.iso}
    >
      <TaskDetailProvider
        theme={settings.theme}
        todayIso={data.today.iso}
        ai={data.ai}
        planning={data.sources.calendar === "live" && !privacy ? { agenda: data.agenda, nowHour: data.today.nowHour, windDown: settings.windDown, use24 } : null}
      >
        {/* "system" leaves the attribute off so globals.css can fall through
            to prefers-color-scheme (see the effective-theme block there). */}
        <div
          className={`morning${settings.surface === "glass" ? " morning--glass" : ""}${settings.motion === "off" ? " morning--still" : ""}${pageScene ? " morning--scene" : ""}${settings.look === "clean" ? " morning--clean" : ""}${settings.calLook === "google" ? " morning--gcal" : ""}`}
          data-theme={settings.theme === "system" ? undefined : settings.theme}
          data-palette={settings.lightPalette}
          data-lightsky={settings.lightSky}
          data-logos={settings.sourceLogos}
          data-cards={settings.cardOpacity}
          data-glass={settings.glassOpacity}
        >
          {/* Everything above is unchanged. Experiment: below it, the day arc and
              the three columns (tasks / plan / replies) are replaced by a
              vertical calendar beside today's tasks. Archived from this view
              (components kept, not rendered): DayArc, PlanCard, EmailList. */}
          {pageScene ? (
            <WeatherScene
              variant="page"
              sky={data.weather.sky}
              {...scene}
            />
          ) : null}
          {settings.surface === "glass" && settings.motion === "on" ? (
            <SkyTint today={data.today} sunrise={data.weather.sunrise} sunset={data.weather.sunset} frozen={frozen} />
          ) : null}
          <div className="dashboard-shell">
          <div className="dashboard-content">
          {settings.topRow !== "classic" ? (
            <TopUnified data={data} settings={settings} theme={settings.theme} frozen={frozen} />
          ) : (
            <div className="topbar">
              <HelloCard
                user={data.user}
                today={data.today}
                scene={
                  settings.motion === "on" ? (
                    <WeatherScene
                      sky={data.weather.sky}
                      {...scene}
                      celestial={false}
                    />
                  ) : null
                }
              >
                <AmbientClock today={data.today} weather={data.weather} use24={use24} theme={settings.theme} frozen={frozen} settings={settings} glance={glanceSource(data, settings.ambientGlance)}>
                  <ClockCard
                    today={data.today}
                    use24={use24}
                    frozen={frozen}
                  />
                </AmbientClock>
              </HelloCard>
              <WeatherCard
                weather={data.weather}
                arc={data.weatherArc}
                agenda={data.agenda}
                nowHour={data.today.nowHour}
                settings={settings}
              />
            </div>
          )}

          {data.demo ? <DemoBanner kind={data.demo} /> : null}
          <SourceNotice issues={data.issues} connectError={connectError} googleEnding={data.googleEnding ?? null} />
          {/* Ids and times only, from live slices; previews and the demo aren't real rows to compare. */}
          <SinceLastLook
            todayIso={data.today.iso}
            timeZone={data.today.timezone}
            use24={use24}
            off={privacy || Boolean(data.demo)}
            messages={
              commsPreview || commsClear
                ? null
                : comms
                  ? messageList.map((m) => m.key)
                  : data.sources.email === "live"
                    ? data.replies.map((r) => r.id ?? r.subject)
                    : null
            }
            events={
              data.sources.calendar === "live"
                ? data.agenda.filter((e) => e.end - e.start < 12).map((e) => ({ key: e.id ?? `n:${e.name}`, start: e.start, end: e.end }))
                : null
            }
            tasks={data.sources.tasks === "live" ? data.tasks.map((t) => t.id ?? `n:${t.name}`) : null}
          />

          {data.sources.tasks === "live" && !privacy ? (
            <ReviewPrompt count={reviewTasks(data.tasks, review).length} mode={review} todayIso={data.today.iso} nowHour={data.today.nowHour} morningHour={settings.dayStart} />
          ) : null}
          {data.sources.tasks === "live" && !privacy ? (
            <WeeklyPrompt day={settings.weeklyReview} todayIso={data.today.iso} nowHour={data.today.nowHour} slipped={slippedTasks(data.tasks).length} clarify={data.clarifyCount} />
          ) : null}

          {/* Sample rows never count as things that need you; the notice above says what's missing. */}
          {settings.layout === "widgets" && comms ? null : !comms && !data.demo && stage.missing.length === 2 && data.sources.email === "off" ? null : comms ? (
            <MessagesStrip
              messages={messageList}
              channels={channels}
              canTask={data.canAddTasks && !privacy}
              todayIso={data.today.iso}
              timeZone={data.today.timezone}
              dayStart={settings.dayStart}
              use24={use24}
              waiting={waitingList}
              nudges={data.nudges}
              aiDraft={data.ai && !privacy}
              theme={settings.theme}
            />
          ) : (
          <AttentionStrip
            agenda={data.sources.calendar === "mock" ? [] : data.agenda}
            tasks={data.sources.tasks === "mock" ? [] : data.tasks}
            replies={data.sources.email === "mock" ? [] : data.replies}
            waiting={data.waiting}
            triage={data.triage}
            nudges={data.nudges}
            okShared={data.okConflicts}
            atRisk={risks}
            incomplete={data.sources.calendar === "mock" || data.sources.tasks === "mock" || data.sources.email === "mock"}
            nowHour={data.today.nowHour}
            theme={settings.theme}
            aiDraft={data.ai && !privacy}
            canTask={data.canAddTasks && !privacy}
            todayIso={data.today.iso}
            use24={use24}
          />
          )}

          {settings.layout === "widgets" ? (
          <>
          <ClarifySwap ai={data.ai}>
            <WidgetGrid
              saved={settings.widgets}
              have={{
                calendar: stage.calendar,
                tasks: stage.tasks,
                week: data.week !== null,
                messages: comms || data.sources.email === "live",
                comms,
                weather: true,
              }}
              widgets={{
                messages: comms ? (
                  <MessagesStrip
                    key="messages"
                    widget
                    messages={messageList}
                    channels={channels}
                    canTask={data.canAddTasks && !privacy}
                    todayIso={data.today.iso}
                    timeZone={data.today.timezone}
                    dayStart={settings.dayStart}
                    use24={use24}
                    waiting={waitingList}
                    nudges={data.nudges}
                    aiDraft={data.ai && !privacy}
                    theme={settings.theme}
                  />
                ) : null,
                calendar: (
                  <CalendarWidget
                    key="calendar"
                    day={calendarCard}
                    agenda={calShown}
                    allDay={data.allDay}
                    today={data.today}
                    windDown={settings.windDown}
                    use24={use24}
                    week={data.week}
                    source={data.sources.calendar}
                    reconnect={data.googleReconnect}
                    googleMark={data.googleCalendar !== false}
                    error={data.sources.calendar === "mock" ? cardError(data.issues, "Today's calendar") : null}
                    asOf={calAsOf}
                    frozen={frozen || data.today.preview === true}
                  />
                ),
                tasks: <Fragment key="tasks">{taskCard}</Fragment>,
                week: data.week ? <WeekStrip key="week" days={data.week} use24={use24} gcal={settings.calLook === "google"} /> : null,
                next: <NextUpGlance key="next" agenda={data.sources.calendar === "mock" ? [] : data.agenda} nowHour={data.today.nowHour} use24={use24} />,
                focus: <FocusGlance key="focus" tasks={data.sources.tasks === "mock" ? [] : data.tasks} todayIso={data.today.iso} nowHour={data.today.nowHour} />,
                inbox: <InboxGlance key="inbox" messages={messageList} />,
                weather: <WeatherGlance key="weather" weather={data.weather} />,
              }}
            />
          </ClarifySwap>
          <SetupHint missing={stage.missing} />
          </>
          ) : (
          <>
          <ClarifySwap ai={data.ai}>
          {stage.calendar && stage.tasks ? (
            <SplitColumns split={settings.split}>
              {calendarCard}
              {taskCard}
            </SplitColumns>
          ) : stage.calendar || stage.tasks ? (
            <div className="twocol twocol--solo">{stage.calendar ? calendarCard : taskCard}</div>
          ) : null}
          </ClarifySwap>
          <SetupHint missing={stage.missing} />

          {data.week ? <WeekStrip days={data.week} use24={use24} gcal={settings.calLook === "google"} /> : null}
          </>
          )}

          <Footline
            left={stage.calendar ? footLeft(calShown, data.today.nowHour) : ""}
            page="day"
            settings={chosen}
            shownTheme={settings.theme}
            health={data.connections.health}
            stamp={footRight(data.today.nowHour, use24)}
          />
          <UndoToast />
          <PrivacyControl on={privacy} />
          {data.sources.calendar === "live" ? <EventAlerts agenda={data.agenda} today={data.today} use24={use24} /> : null}
          {/* The demo has nothing live to glance at, so its tab keeps the page's own title. */}
          {data.demo ? null : (
            <TabTitle
              mode={settings.tabTitle}
              privacy={privacy}
              agenda={data.sources.calendar === "live" ? data.agenda : null}
              tasks={data.sources.tasks === "live" ? data.tasks : null}
              today={data.today}
              frozen={data.today.preview === true}
            />
          )}
          </div>
          </div>
        </div>
      </TaskDetailProvider>
    </EventDetailProvider>
    </FocusProvider>
    </HighlightProvider>
    </PrivacyProvider>
  );
}
