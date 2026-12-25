# Reference

The full technical reference: every integration, endpoint and deployment detail. New here? Start with the [setup guide](SETUP.md).

## Overview

A personal morning dashboard: weather, today's calendar beside today's tasks, the messages that need a
reply, and a one-line note on the shape of the day. Next.js (App Router), TypeScript and Tailwind v4.

The UI began as a reproduction of a Claude Design file, and its class names and stylesheet structure are
still the base of [`src/app/globals.css`](../src/app/globals.css). Since late October 2026 it deliberately
departs from that reference (new palettes, layouts and settings); [DESIGN_LOG.md](../DESIGN_LOG.md)
records each change and why.

## Quick start

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. With no configuration it renders the reference
design with frozen mock data (**demo mode**).

## Health page

The page exists only on a deployment with Health set up: `HEVY_API_KEY`, FatSecret credentials, or
your health preferences (`NEXT_PUBLIC_HEALTH_REST_DAYS` / `NEXT_PUBLIC_NUTRITION_GOALS`). Without one, `/health` is a 404 and the command menu leaves it out.

Reach it from the footer's ⚙ menu ("Pages and settings") or ⌘K; its "← My day" link goes back.
The scenic header and ambient clock stay on My day. Health shares its display settings, palettes, and
card/row styling. Health starts with today's actionable priorities: a
weekday-matched Hevy routine, completed sessions, today's nutrition against goals,
remaining water against your editable target, and a recovery check-in. Weekly
status, timelines and longer-term insights sit below “Patterns & progress”.
Routine names match the day of the week. Rest days come from
`NEXT_PUBLIC_HEALTH_REST_DAYS` (e.g. `"wed,fri"`; none by default); on one,
the workout card disappears unless a matching routine or completed workout exists.
The weekly goal counts five distinct training days. Routine choices stay in
this browser and do not write workouts in Hevy.
It provides:

- A rolling seven-day training view using Hevy when configured, with every
  logged set, warm-up label, rep count, weight, cardio metric and effort rating.
- A broad progression view with one matching-rep comparison per exercise,
  median percentage change, directional bars, and four- or twelve-week views.
  Comparison coverage is explicit; individual lift charts expand on demand.
- A clickable training activity map and visual overview: weekly training-day ring,
  strength-direction distribution, sleep bars, and today's energy dots.
- Manual sleep trends and a short list of follow-ups, each with source context.
  Only the unconfigured/public demo uses sample sleep and training data.
- A shared seven-day timeline aligning Hevy workouts, FatSecret protein,
  sleep and energy by local date. Browse twelve weeks and select a date for
  daily fuel, same-day workout details, and manual check-in context.
- Daily macro/meal views against your own goals, preset with
  `NEXT_PUBLIC_NUTRITION_GOALS` (e.g. `"calories=2400,protein=150"`; none by default).
  Today’s progress bars show percentages and remaining amounts. All goals are
  editable; carbs and fat are supporting totals unless targets are set.
  Targets stay browser-local; no personal nutrition records are saved locally.
  Until account authorization succeeds, nutrition stays unknown instead of zero.
- A working daily check-in for energy, sleep, soreness, steps, water, and notes.
  Water uses tappable bottles (empty → half → full → empty), with a remembered bottle
  size in fluid ounces/mL; changing size preserves previously logged volume.
  Dashboard bottle taps save water immediately, independently of check-ins.
- Editable training, sleep, steps, and hydration targets; example targets are
  starting values, not personalized recommendations.
- Expandable earlier workouts, check-in history, and source/integration details.
  FatSecret application authentication is prepared; personal diary authorization
  is still required before nutrition data can be displayed.

Check-ins and targets are stored only in this browser under
`dashboard_health_v1`, with at most 90 dated check-ins retained. They do not
sync or go to the server, Hevy, or an AI service. Today's check-in can be
edited or deleted; clearing the site's browser storage removes all entries
and targets. A date change opens a fresh daily check-in in the dashboard's
resolved timezone.

### Prepare the Hevy connection

Hevy API access requires Hevy Pro. Generate a key in
[Hevy developer settings](https://hevy.com/settings?developer), then put it in
the gitignored `.env.local` file:

```dotenv
HEVY_API_KEY="your-key-here"
```

Keep the real key out of chat, source control, and `NEXT_PUBLIC_` variables.
Restart the dev server after saving it, then open
<http://localhost:3000/api/health/hevy>. A successful check returns
`connected: true` and the workout count. Missing keys, rejected keys, rate
limits and outages have distinct messages. `DASHBOARD_FORCE_MOCK=true`
disables Hevy calls even when a key is present.

The server-only client in `src/lib/hevy/client.ts` supports read-only,
explicitly paginated workout history, routines, exercise metadata and preferred
weight units. It uses a fixed Hevy origin, timeouts and no persistent caching;
credentials and upstream error bodies are never returned or logged. The
connection probe does not write to Hevy or return workout details.

With a key configured, `/health` uses your **real Hevy training data**. The
server adapter in `src/lib/hevy/data.ts` loads every history page (up to 100
pages / 1,000 workouts), checks completeness against the workout count, and
normalizes dates into the dashboard's timezone. It shares a five-minute
in-memory workout cache between requests, coalesces concurrent refreshes,
and reuses exercise metadata for up to an hour. Nothing writes to Hevy.

Strength charts compare the same exercise at the same rep count, exclude
warm-ups, use actual logged dates, and follow your Hevy kg/lb preference.
They do not estimate 1RM or treat increasing assistance as progress. Primary
muscle working-set totals and saved routines are available in expandable
sections. Workout details preserve different sets rather than multiplying
the first set across an exercise.

A genuine empty history stays empty. During an outage, a labeled previous
sync may be retained in memory for up to 24 hours; without a previous sync,
training shows unavailable rather than substituting samples. Rejected
credentials clear the cached training history. Optional exercise metadata
failures are labeled and leave the workout list usable. The next refresh
retries after a one-minute backoff.

Sleep, energy, soreness, steps and water remain manual check-in data, with
missing nights excluded from sleep averages. FatSecret nutrition stays unknown until the separate account connection is authorized.
See the [official Hevy API docs](https://api.hevyapp.com/docs/).

For deployment, add `HEVY_API_KEY` only to the **private Vercel project** and
redeploy that project. Leave it unset on the public demo. Local `.env.local`
settings do not automatically transfer to Vercel.

## How data flows

Every card renders from the typed model in [`src/lib/types.ts`](../src/lib/types.ts).
[`src/lib/dashboard-data.ts`](../src/lib/dashboard-data.ts) assembles one `DashboardData` from whatever
sources are configured. Each slice is one of three states:

- **live**: read just now.
- **off**: not set up. Its card is hidden (the other card takes the full width) and a short hint links to
  Settings → Connections. Never sample rows.
- **failed**: set up, but the read failed. The card shows its error (`card__error`) and `SourceNotice`
  names the service, the cause and the fix. If an earlier read from today is still in memory (3 hours at
  most), the card shows it dimmed under "As of 9:12am" instead, read-only.

Only **demo mode** (nothing configured, or `DASHBOARD_FORCE_MOCK=true`) shows the frozen sample data in
[`src/lib/mock-data.ts`](../src/lib/mock-data.ts), under a banner that says so.

| Component | What it shows |
|---|---|
| `TopUnified` / `HelloCard` + `WeatherCard` | greeting, clock, weather and the day note (the top row's four looks) |
| `PromptSlot` | one prompt at a time, with "n more": a failed read and its fix, the resume note, the day or weekly review, "Do next", or what changed since you last looked |
| `MessagesStrip` | Slack, work, school and personal mail as one list (with Composio); otherwise `AttentionStrip`, a line of counts |
| `DayCalendar` | today as a Google-Calendar-style day view, with the Now/Next readout, conflicts and Join |
| `TaskList` | today's Todoist tasks, the Overdue group, Clarify and the reviews |
| `SplitColumns` | the calendar beside the tasks, with an adjustable split |
| `WeekStrip` | today and the next six days: booked hours and tasks due |
| `WidgetGrid` | the same cards as a resizable grid, when Layout is Widgets |
| `Footline` | the footer: ⚙ Pages and settings, the Connections dot, "N done today", refreshed-at |

`DayArc`, `PlanCard`, `EmailList` and the left icon rail `DashboardNav` are archived: kept in the repo, not
rendered.

**Settings** live on the `/settings` page (General, Appearance, Scenery, Calendar, Privacy, Connections,
About & advanced); the footer's ⚙ is a quick menu with the most used ones, and ⌘K searches all of them.
Choices are stored in the `dashboard_prefs` cookie. A URL parameter wins over the cookie, which wins over the
defaults (for `dayStart`/`dayEnd`/`weatherStart`, `DASHBOARD_ARC_FROM`/`_TO` sit between the cookie and the
defaults), so `/?theme=dark&density=focused&dayStart=8&dayEnd=24` previews a look without saving it. The
full list is under [Settings](#settings).

**Day / weather window.** `dayStart`/`dayEnd` set the calendar's hours (`dayEnd` can be `24`, midnight).
`weatherStart` is independent of `dayStart`: the weather curve can start later than the calendar; it
always shares the end.

`AutoRefresh` re-renders the page every 60s while the tab is visible (and on tab re-focus), so the clock,
weather, tasks and agenda stay current. It waits while you're mid-action: a menu or dialog open, typing,
dragging, or input in the last two seconds.

## Integration phases

Copy [`.env.example`](../.env.example) to `.env.local` and fill in a phase to turn
it on. Each is independent; a source you leave out is simply hidden. Every variable is listed under
[Environment variables](#environment-variables). Keys can also be entered in the app, see
[Keys in Settings](#keys-in-settings).

### Phase 1 — UI shell (done)
Nothing to configure.

### Phase 2 — Weather (Open-Meteo, no API key)
Set `DASHBOARD_WEATHER_ENABLED="true"` (or configure any other phase — weather
then goes live automatically). Source:
[`src/lib/weather/open-meteo.ts`](../src/lib/weather/open-meteo.ts).

The card shows the resolved place, current temp + condition, and an
interactive hourly temperature curve (hover / drag to scrub — the readout
names the calendar block each hour falls in).

**Location follows the device.** On first load the browser asks to share your
position (`LocationSync` → `POST /api/location` → an httpOnly cookie, rounded
to ~1 km); weather, the clock, the greeting and every event/task time then key
off wherever you are. Resolution order: `?lat=&lon=&tz=` query → device cookie
→ `DASHBOARD_LATITUDE`/`LONGITUDE`/`TIMEZONE` → San Francisco. `DELETE
/api/location` forgets the stored position.

### Phase 3 — Todoist (personal API token)
`TODOIST_API_TOKEN` — from Todoist → Settings → Integrations → Developer.
Optional `TODOIST_FILTER` (default `(today | overdue)`).
Source: [`src/lib/tasks/todoist.ts`](../src/lib/tasks/todoist.ts).

**Full task management from the dashboard.** Click the checkbox to complete a
task; click the task to open an editor popover with rename, priority, due-date
quick chips + free-text ("fri 3pm"), postpone, **move to another project**,
labels, deadline, planned duration, notes, and delete; right-click for Todoist's own task menu. **+ Add
task** opens a Todoist-style composer, and **Q** anywhere opens Quick Add: one line in Todoist's quick-add
syntax ("Call Sam tomorrow 3pm p1 #Work"), parsed by Todoist itself. Every change auto-saves and one-click
writes offer Undo. The personal token already has full account access — no extra scope needed.

### Phase 4 — Google Calendar (read + edit events) + Gmail (read + label/archive)
1. Google Cloud console → create an **OAuth client ID** (Web application).
2. Enable the **Google Calendar API** and **Gmail API**.
3. Add redirect URI `http://localhost:3000/api/auth/google/callback`.
4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
5. Add your Google address as a **test user** on the OAuth consent screen.
6. Visit `/api/auth/google` once to grant access. Tokens are cached
   server-side — in `.data/google-tokens.json` (gitignored) by default, or in
   Redis when `UPSTASH_REDIS_REST_URL`/`_TOKEN` (or `KV_REST_API_URL`/`_TOKEN`
   — what the Vercel Marketplace Upstash integration actually injects) are
   set (required on a serverless host — see [Deploying](#deploying)).
   Disconnect at `/api/auth/google/logout`.

**Multiple calendars.** The agenda auto-discovers and merges *every*
calendar this account can see — your own plus any calendar someone else has
shared with it, even from a different Google account. `calendar.readonly`
already covers anything shared with you, so no extra consent is needed.
Leave one out with `GOOGLE_CALENDAR_EXCLUDE_IDS` (comma-separated
addresses/ids). Blocks take each event's Google color (else its calendar's),
shown in the dashboard's own shade; `GOOGLE_CALENDAR_COLORS`
(`"Personal=banana,Work=blueberry"`, by calendar id or legend name) overrides a
calendar's color on the dashboard only. One calendar failing (revoked access) doesn't blank the
others — it's dropped and logged, and what's still reachable renders
normally.

**Editing an event.** Click a block on the calendar to read it the way Google Calendar shows it (guests and
their answers, repeat, reminders) and answer Yes / No / Maybe. The pencil lets you
rename, reschedule (date + start/end time), edit the location, or edit the
description — every field auto-saves — and to delete it, with a
confirm step. This needs the `calendar.events` scope (view/edit events on
every calendar, not calendar-management/sharing) in addition to
`calendar.readonly`; reconnect (`/api/auth/google/logout` →
`/api/auth/google`) if you connected before this scope was added. Deleting
or rescheduling only ever touches the single occurrence you clicked — a
recurring event's other instances are untouched, the same as Google
Calendar's own default "This event" behavior. Guests, notifications, and
recurrence itself aren't editable here — **Open in Calendar** on the same
card jumps to the real event for anything not covered.

**Personal mail** shows the inbox as Gmail does, minus its Promotions and Social tabs: the last 14 days,
read or unread, newest first, up to 100 conversations. Nothing else is filtered out; bulk mail is only
flagged so the background AI triage skips it. Override the search with `GMAIL_QUERY` (default
`in:inbox -category:promotions -category:social newer_than:14d`).

**Clearing a message.** Each email row (in Messages or the reply queue) has **Archive** (out of the
inbox, kept in All Mail, like Gmail's own Archive; email is never trashed or
deleted from the dashboard, see `src/lib/google/no-send.ts`) and **Move…** (apply a label and pull it out of the inbox —
picks from your existing labels, shown in Gmail's own colors, or type a new
one to create it). This needs the broader `gmail.modify` scope rather than
`gmail.readonly` — it can read and label, and the code refuses Gmail's trash
and delete calls; it could never make a permanent, bypass-the-trash delete (that needs the much wider `mail.google.com` scope,
which this app deliberately doesn't request). If you connected Google before
this scope changed, disconnect and reconnect (`/api/auth/google/logout` →
`/api/auth/google`) to re-consent. Both actions clear the row from the card
immediately — they don't wait on the page-wide refresh that follows to
reconcile the count.

**Expired sign-in.** If Google rejects the stored refresh token (revoked, or
expired after 7 days while the OAuth consent screen is in *Testing* — publish
the app to avoid that), the calendar and messages show a **Reconnect Google** link; it goes to
`/api/auth/google?return=settings`. The token store keeps `connectedAt` (the consent time; a refresh
carries it over, older records lack it), so from day 6 My day shows a quiet "Google
sign-in ends tomorrow · Reconnect" line and Settings → Connections shows the sign-in's
age. `GOOGLE_OAUTH_PUBLISHED=true` turns that off for a published or Personal app
([SETUP.md 7.6](SETUP.md#76-stop-the-weekly-sign-in)). Sign-in errors come back as a code only (`?google=error:<code>`) and
are shown with their exact fix (`lib/google/sign-in-help.ts`); a 403
`SERVICE_DISABLED` from Calendar or Gmail says which API to enable rather than
asking to reconnect.

Sources: [`src/lib/google/`](../src/lib/google/).

### Phase 4a — Calendar link (read-only iCal, no sign-in)
`ICAL_URLS` takes one or more secret iCal addresses, comma-separated (Google's "Secret address in iCal
format", an iCloud public calendar's `webcal://` link, Outlook's published ICS). The server fetches
each with a 10 s timeout and a 5 MB cap, keeps the text in memory for 5 minutes, and parses it with a
small reader (`src/lib/ical/parse.ts`: VEVENT, DTSTART/DTEND/DURATION with TZID, UTC, floating and
all-day times, Outlook's Windows zone names, RRULE DAILY/WEEKLY/MONTHLY/YEARLY with INTERVAL, COUNT,
UNTIL, BYDAY, BYMONTHDAY, BYMONTH and BYSETPOS, EXDATE, RECURRENCE-ID overrides, cancelled and free
events). Occurrences from today through the next six days become read-only events (no `id`) and join
the agenda, all-day banners and week strip through `mergeAgendas`, so a meeting on both a link and
Google shows once (Google's editable copy wins). With only links, the calendar card is live but takes
no drops or edits (`DashboardData.calendarWritable`). Each link fails on its own as a `SourceIssue`
("Calendar link 2"); the address never appears in an error, log or the page.

Sources: [`src/lib/ical/`](../src/lib/ical/).

### Phase 4b — Work and school channels (Composio)
Slack, a work and a school Gmail, and the work and school calendars, read through
[Composio](https://composio.dev) connections you've already made. Set
`COMPOSIO_API_KEY` to your Composio Connect key (`ck_…`, Composio → Settings →
API Key, the one "for MCP clients") and one connected account per channel (`COMPOSIO_SLACK_ACCOUNT`, `COMPOSIO_WORK_GMAIL`,
`COMPOSIO_SCHOOL_GMAIL`, `COMPOSIO_WORK_CALENDAR`, `COMPOSIO_SCHOOL_CALENDAR`):
the account's id (`slack_red-castle` style) or alias. Leave any of them out to
skip that channel. Server-only; never `NEXT_PUBLIC_`.

The dashboard talks to Composio the way an MCP client does (`connect.composio.dev/mcp`,
one `COMPOSIO_MULTI_EXECUTE_TOOL` call per read), so it uses the same connections
as Composio's chat connector; no developer project or reconnecting. Answers too
large for Composio to send inline come back as a preview, which the dashboard
treats as an error rather than read part of a list: Slack searches ask for 40
results, and calendar reads leave out event descriptions.

"Needs attention" becomes **Messages**: what's waiting on you in every channel,
with Reply (opens Slack or Gmail), Make task, Archive / Mark read, and Later.
Conflicts move into the calendar's header, overdue into the task card's.
Work and school events join today's calendar and the week strip, each meeting
once (`lib/calendar-merge.ts`), read-only, opening in Google Calendar.
`?comms=preview` shows Messages with sample rows before Composio is set up, `?comms=clear` its "All clear"
line. Clarify reads each inbox's to-do label: `GMAIL_TODO_LABEL` for personal mail (default `@@TO-DO`),
`COMPOSIO_WORK_TODO_LABEL` / `COMPOSIO_SCHOOL_TODO_LABEL` for work and school (default: the personal
label's name).

The dashboard runs only the Composio tools in
[`src/lib/composio/allowlist.ts`](../src/lib/composio/allowlist.ts): searches and
reads, Slack's read cursor, and moving a Gmail message in or out of the inbox.
Nothing that sends, posts, drafts or deletes; `check-no-send` refuses those tool
names in the code too.

### Phase 4c — Notion in-tray (Clarify)
Clarify also sorts the notes waiting in your Notion in-tray: the Notes database
where Status is Inbox. A note becomes a task or event, is kept in Notion with a
Type and Project, is marked done, or goes to Notion's trash; each with an undo.

1. Create an internal integration at [notion.so/my-integrations](https://www.notion.so/my-integrations)
   (needs workspace owner). Capabilities: Read content and Update content; no
   Insert content, no user information.
2. Copy its secret into `NOTION_TOKEN`.
3. Share **only** the Notes and Projects databases with it: open each
   database as a full page → ⋯ → Connections → add the integration. Don't share
   Home, or it sees everything under it.
4. In Notes, ⋯ → Manage data sources → ⋯ next to Notes → Copy data source ID,
   and set `NOTION_INTRAY_SOURCE` to it.

Both go in `.env.local` and the private Vercel project only. The dashboard only
reads, updates a note's Status / Type / Project, and trashes or restores it
([`src/lib/notion/parse.ts`](../src/lib/notion/parse.ts) `assertNotionAllowed`);
nothing creates, moves or permanently deletes pages (trash and restore only), and note text is never stored.

### Phase 5 — Daily summary (Anthropic API)
`ANTHROPIC_API_KEY`. Model defaults to `claude-opus-5`; override with
`ANTHROPIC_MODEL` (e.g. `claude-haiku-4-5` — plenty for a one-liner and much
cheaper). Without a key, a deterministic sentence is used instead.
Route: `GET|POST /api/summary`. Source:
[`src/lib/anthropic/summary.ts`](../src/lib/anthropic/summary.ts).

### Phase 6 — AI drafting and suggestions (any OpenAI-compatible API)
Optional. Set `LLM_BASE_URL` (e.g. `https://api.openai.com/v1`, or a campus or self-hosted chat API),
`LLM_API_KEY` and `LLM_MODEL` in `.env.local` (run `npm run llm:models` to list the model ids your key can
use). Needs Google connected. Adds reply **drafts** (saved as Gmail drafts, never sent; a draft with
`[placeholders]` left in it can't be saved), an AI line on each message ("AI summary · may be wrong",
screened for links, numbers and urgent wording the message doesn't contain), suggestions in the reply
queue and Clarify, Task Assist, Ramble (speak, get tasks back) and Waiting-on follow-ups. Every suggestion
needs a click before anything is written. The key is read only on the server; set it **only on the private
deployment**, never the public demo. With the dashboard's MCP connected, Claude can make these suggestions
instead and the model becomes the backup (see [Claude MCP](#claude-mcp)). Source: [`src/lib/llm/`](../src/lib/llm/).

### Keys in Settings

Instead of editing `.env.local`, the Todoist token, Hevy key, Notion token and in-tray id, the AI model's
URL/key/model and the Composio key and accounts can be entered in **Settings → Connections**. Set
`DASHBOARD_SECRETS_KEY` (`openssl rand -hex 32`) first; saved keys are encrypted with it (AES-256-GCM) and
kept in Redis (`dashboard:keys`) or the gitignored `.data/keys.json`. On Vercel the forms also need
`DASHBOARD_KEYS_IN_UI=true` and Redis; leave both off the public demo. A key is checked with one read-only
call before it's kept (Composio isn't), never shown again (only "saved · when"), and a variable set in the
environment always wins over a saved one. Source: [`src/lib/keys/`](../src/lib/keys/).

## Endpoints

Every route under `src/app/api`. Guards: **site** = `rejectCrossSite` (403 from another website),
**AI** = `guardAi` (site check, the model configured, an hourly cap), **privacy** = `rejectInPrivacy` (423 in
privacy mode), **todoist** / **google** / **composio** / **notion** = 400 unless that source is configured.
Ids in the path are validated before they reach Todoist, Google, Gmail or Notion. With the optional login on,
every route also needs the session cookie except `/api/login*`, `/api/protection/ping` and the MCP routes.

| Route | Purpose | Guards |
|---|---|---|
| `GET /api/status` | which integrations are configured | — |
| `GET /api/protection/ping` | answers the protection check; reaching it without a sign-in means the address is open | — |
| `GET/POST/DELETE /api/location` | read / set / forget the device location (an httpOnly cookie, rounded to ~1 km) | site |
| `POST /api/login` · `POST /api/login/logout` | the optional built-in login (rate-limited) and sign out | site |
| `GET /api/auth/google` | start Google OAuth (`?return=settings` comes back to Connections); locked on an unprotected hosted address | google |
| `GET /api/auth/google/callback` | OAuth redirect target; errors come back as `?google=error:<code>` | — |
| `GET/POST /api/auth/google/logout` | forget the stored Google tokens | site |
| `POST /api/auth/fatsecret` · `GET .../callback` · `POST .../disconnect` | connect, finish and disconnect the FatSecret food diary | site |
| `GET /api/tasks/meta` | projects, sections and labels for the editors | todoist |
| `POST /api/tasks` | create `{ content, projectId?, sectionId?, parentId?, priority?, due?, labels?, … }` | site, todoist |
| `POST /api/tasks/quick` | Quick Add: one line, parsed by Todoist | site, todoist |
| `POST /api/tasks/reschedule` | move up to 100 tasks in one Todoist Sync batch `{ moves: [{ id, date }] }` (time and repeat kept); answers `{ moved, failed }` | site, todoist |
| `PATCH /api/tasks/[id]` | edit `{ content?, priority?, todoistPriority?, date?, due?, labels?, description?, deadline?, durationMinutes?, projectId?, sectionId? }` | site, todoist |
| `DELETE /api/tasks/[id]` | delete a task (asks first; can't be undone) | site, todoist |
| `POST /api/tasks/[id]/complete` · `.../reopen` | mark done / undo | site, todoist |
| `POST /api/tasks/[id]/duplicate` | duplicate a task | site, todoist |
| `POST /api/tasks/[id]/assist` | Task Assist: a clearer title, subtasks or tips (nothing written) | AI, privacy, todoist |
| `POST /api/tasks/ramble` | Ramble: spoken text → tasks to review (nothing written) | AI, todoist |
| `POST /api/highlight` | set or clear today's or tomorrow's one thing | site, todoist |
| `GET /api/review/week` | tasks completed this week, for the weekly review | privacy, todoist |
| `POST /api/events` | create `{ name, date, startTime, endTime, taskId?, calendarId? }` | site, google |
| `GET /api/events/[id]` | the event card: guests and answers, repeat, reminders, whether you can edit | privacy, google |
| `PATCH /api/events/[id]` | edit, reschedule (`date`, `startTime`, `endTime` together), answer (`rsvp`), or `{ restore: true }` | site, google |
| `DELETE /api/events/[id]` | delete one occurrence | site, google |
| `GET /api/events/day` | one day's events, for Clarify's clash check | privacy, google |
| `POST /api/events/prep` | meeting prep: recent threads with the guests and related tasks (no AI) | site, privacy, google |
| `POST /api/conflicts/ok` | "It's fine" on a conflict, shared across devices for the day | site, google |
| `GET /api/replies/meta` | Gmail labels (with Gmail's colors) and the connected address | google |
| `POST /api/replies/[id]/move` · `.../restore` | `{ label }` file out of the inbox, or put back (undo of archive or move) | site, google |
| `POST /api/replies/[id]/draft` · `.../draft/save` | AI reply draft; save it as a Gmail draft (never sent; 422 with placeholders left) | AI (+ privacy for draft) |
| `POST /api/replies/[id]/task` | AI task fields from an email (nothing written) | AI |
| `POST /api/replies/triage` | AI suggestions for the reply queue | AI, privacy |
| `POST /api/messages/action` | `{ channel, action: "archive" \| "unarchive" \| "read", sourceId }` from Messages | site, google/composio |
| `GET /api/messages/full` | the whole message or thread, as text | site, privacy, google/composio |
| `GET/POST /api/messages/later` | Later snoozes, synced across devices | site, google/composio |
| `GET /api/clarify` | the Clarify list (Inbox tasks, to-do mail, Notion notes) | privacy |
| `GET /api/clarify/message/[id]` | one to-do email's text | privacy, google |
| `POST /api/clarify/thread/[id]` | `{ action: "clear" \| "file" \| "archive" \| "restore" }` on a to-do thread (work/school: clear, archive, restore) | site, google/composio |
| `GET/POST /api/clarify/note/[id]` | read a Notion note; sort, restore, trash or untrash it | site, notion |
| `POST /api/clarify/suggest` | AI suggestions for Clarify items (Claude's kept ones first) | AI, privacy |
| `POST /api/clarify/learn` | record how a suggested task was changed, for the task style | site, todoist |
| `GET/POST/DELETE /api/ai/feedback` | the AI's learning loop: this week's score and lessons; record kept or changed; forget a lesson | site, privacy |
| `POST /api/plan/suggest` | AI schedule suggestions (no UI since the Plan card was archived) | AI |
| `GET/POST /api/summary` | regenerate the day note, or from an explicit body | site, privacy |
| `GET /api/health/hevy` | Hevy connection check (count only) | site |
| `GET /api/health/fatsecret` · `.../day` | FatSecret application check; one day's meals | site (+ privacy for day) |
| `POST /api/connections/test` | Settings → Connections "Test": one read-only call to a source (20/min) | site |
| `POST /api/settings/keys` | save or remove a key entered in Settings (write-only) | site, privacy |
| `POST/GET/DELETE /api/mcp` | the dashboard's MCP server for Claude (see below) | bearer token or OAuth |
| `GET /api/mcp/oauth/authorize` · `POST .../token` | Claude chat's OAuth sign-in (MCP-only project) | client id/secret, PKCE |
| `POST /api/mcp/oauth/consent` · `.../revoke` | approve on the private deployment; Disconnect | site |
| `GET /.well-known/oauth-authorization-server` · `.../oauth-protected-resource` | OAuth metadata for Claude chat | — |

## Claude MCP

The dashboard is also an MCP server, so Claude can read it: today (events, conflicts,
free time, tasks, weather), messages with their AI summaries, the week ahead, tomorrow,
Hevy training, and a "what next" breakdown. It can also make the dashboard's AI suggestions
(below). It changes nothing in Todoist unless you turn on task writes.

It's off until you give it a token, and it stays on your computer: on Vercel it also needs
`DASHBOARD_MCP_REMOTE=true`, which phase one doesn't use.

1. Add a long random token to `.env.local` (never commit it):

   ```bash
   printf '\nDASHBOARD_MCP_TOKEN=%s\n' "$(openssl rand -hex 32)" >> .env.local
   ```

2. Restart `npm run dev`, then connect Claude Code (user scope, so it works from any folder):

   ```bash
   claude mcp add --scope user --transport http morning-dashboard http://localhost:3000/api/mcp --header "Authorization: Bearer $(grep '^DASHBOARD_MCP_TOKEN=' .env.local | cut -d= -f2-)"
   ```

3. In Claude Code, ask "what's on my dashboard today?" The dev server must be running.

Read tools: `get_today` (events, conflicts, free time, tasks, weather, today's one thing or Do next),
`get_focus` (what to do next: ranked tasks with reasons, the next free stretch and what fits, a recommended
action per calendar conflict, messages to answer), `get_messages` (`channel?`, `limit?`), `get_week`,
`get_tomorrow`, `get_health`, `get_clarify_queue` (everything waiting in Clarify, for a weekly sorting
session: Inbox tasks, to-do mail and Notion notes, with how to handle each).

**AI suggestions.** With the local token, Claude also gets `get_ai_work` and
`save_ai_suggestions`: the first hands out Clarify items, reply-queue mail and Waiting on threads
with the dashboard's own prompts, the second runs Claude's answer through the same checks and
keeps it where the page reads suggestions. Claude is the main AI: a suggestion it made is never
replaced. The dashboard's own model (`LLM_*`) fills anything new at once so
nothing waits, and Claude redoes those on its next run. A scheduled Claude Code task calls these
a few times a day; the dev server must be running for it to reach them. They only store
suggestions; applying one is still a click on the page.

**Task writes (opt-in).** With `DASHBOARD_MCP_WRITES=true` in `.env.local` (restart the
dev server), Claude can also `create_task` (with `fromMessage` to turn a message into a
task, its sender, subject and link in the notes), `update_task`, `complete_task`,
`reopen_task` and `list_projects`. Todoist only, with the same checks as the page's task
routes; there's no delete, nothing sends, and nothing books calendar time. Claude Code asks
before each call unless you've allowed the tool. A slice that couldn't be read comes back empty with a note saying why, never
as sample data. Message text is marked as third-party content. Sleep, energy and water
check-ins live in the browser only, so the MCP can't see them.

**A read-only token.** `DASHBOARD_MCP_READ_TOKEN` (optional, another `openssl rand -hex 32`) is a
second bearer token that only ever gets the read tools: no task writes even with
`DASHBOARD_MCP_WRITES=true`, and no `get_ai_work`/`save_ai_suggestions`. Give it to everyday
clients and keep `DASHBOARD_MCP_TOKEN` for the one that should write. It's compared in equal time
like the main token and follows the same rules (404 when nothing is set, off on Vercel without
`DASHBOARD_MCP_REMOTE=true`, 403 for a foreign `Origin`). Set to the same value as the main token,
it wins, so that token only reads. Either token alone turns the MCP on.

**Access log.** Every tool call is recorded with its time, tool, caller (Claude Code, the
read-only token, Claude chat), whether it worked, and for a Todoist write the task's id. Never
arguments, results or any text. Settings → Connections shows the last 20 as "Claude · last 20
calls". It's kept 14 days (Redis list `dashboard:mcp:log`, capped at 200, or
`.data/mcp-log.json`).

### Claude chat (remote, read-only)

Claude chat runs on Anthropic's servers, so it can't reach `localhost`, and the private
deployment's Vercel Authentication turns it away. It connects through a **second Vercel project**
that serves only the MCP and its sign-in. You approve the connection on the private deployment,
so Vercel's sign-in is what stands between it and your data. Remote callers get the read tools
only. Disconnect any time from Settings → About & advanced.

1. **Make the client credentials** (once, on your computer; nothing is printed):

   ```bash
   printf 'claude-%s\n' "$(openssl rand -hex 6)" > /tmp/mcp-client-id
   openssl rand -hex 32 > /tmp/mcp-client-secret
   ```

2. **Create the MCP project.** In Vercel, choose Add New Project, import this repo again and name it, e.g.,
   `dashboard-mcp`. Give it the private project's env vars (integrations, Redis, LLM), then add:
   - `DASHBOARD_MCP_ONLY=true` and `DASHBOARD_MCP_REMOTE=true`;
   - `DASHBOARD_MCP_CLIENT_ID` and `DASHBOARD_MCP_CLIENT_SECRET` (from the two files);
   - `DASHBOARD_MCP_PUBLIC_URL`: this project's production URL;
   - `DASHBOARD_MCP_APPROVE_URL`: the private project's URL.

   Leave `DASHBOARD_MCP_TOKEN` and `DASHBOARD_MCP_WRITES` unset there. Under Deployment Protection,
   use **Standard Protection**, which keeps previews behind Vercel's sign-in and leaves the
   production domain open. Redis is required: both projects must use the same one.
3. **On the private project**, add the same four `DASHBOARD_MCP_CLIENT_ID` / `_CLIENT_SECRET` /
   `_PUBLIC_URL` / `_APPROVE_URL` values and redeploy. Its protection stays as it is.
4. **In Claude**, go to Settings → Connectors → Add custom connector. Use the URL
   `<DASHBOARD_MCP_PUBLIC_URL>/api/mcp`, and under Advanced settings paste the client ID and
   secret. Connect: you land on the dashboard's **Allow** page (sign in to Vercel if asked), press
   Allow, and you're back in Claude. Then `rm /tmp/mcp-client-id /tmp/mcp-client-secret`.

The MCP project answers only `/api/mcp`, `/api/mcp/oauth/authorize|token` and the two
`/.well-known/oauth-*` documents, and 404s everything else. The same applies to any request for
`DASHBOARD_MCP_PUBLIC_URL`'s host, even if `DASHBOARD_MCP_ONLY` is forgotten. Codes last five minutes
and work once; access tokens last an hour, refresh tokens 30 days and rotate. Only hashes of these
are stored. Disconnect deletes the grant, and every token stops working on its next call.

## Settings

Every setting, generated from [`src/lib/settings-registry.ts`](../src/lib/settings-registry.ts) and the
defaults in [`src/lib/settings.ts`](../src/lib/settings.ts). Some only show when another is set (Card opacity
with Scene and Motion, Light sky and Sky time with the time-of-day sky, Widgets with the Widgets layout).

<!-- settings-table:start (generated by `npm run docs:settings`; don't edit by hand) -->
| Section | Setting | Key | Options | URL param | Default |
|---|---|---|---|---|---|
| General | Time format | `timeFormat` | `12-hour` · `24-hour` | `?timeFormat=`, `?time=` | `12-hour` |
| General | Day starts | `dayStart` | hour, 0–24 | `?dayStart=` | `6` |
| General | Day ends | `dayEnd` | hour, 0–24 | `?dayEnd=` | `22` |
| General | Weather starts | `weatherStart` | hour, 0–24 | `?weatherStart=` | `6` |
| General | Wind down at | `windDown` | hour, 0–24 | `?windDown=` | `21` |
| General | Weekly review | `weeklyReview` | `fri` (Friday afternoon) · `sun` (Sunday afternoon) · `off` | `?weekly=` | `fri` |
| General | Single-key shortcuts | `singleKeys` | `on` · `off` | `?keys=` | `on` |
| General | Do next | `doNext` | `on` · `off` | `?donext=` | `on` |
| General | Focus cycle | `focusCycle` | `30` (30 / 5 / 5) · `45` (45 / 5 / 10) · `20` (20 / 5 / 5) | `?cycle=` | `30` |
| General | Density | `density` | `comfortable` · `focused` | `?density=` | `comfortable` |
| Appearance | Theme | `theme` | `light` · `dark` · `system` · `timed` (Daylight) | `?theme=` | `system` |
| Appearance | Light palette | `lightPalette` | `daylight` (Clean daylight) · `clay` (Desert clay) | `?palette=` | `daylight` |
| Appearance | Style | `look` | `clean` · `cards` | `?look=` | `clean` |
| Appearance | Surfaces | `surface` | `solid` · `glass` | `?surface=` | `solid` |
| Appearance | Card opacity | `cardOpacity` | `solid` · `subtle` · `sheer` · `frosted` | `?opacity=` | `solid` |
| Appearance | Card opacity | `glassOpacity` | `clear` · `frosted` · `milky` · `solid` | `?glass=` | `frosted` |
| Appearance | Source logos | `sourceLogos` | `color` (On) · `off` | `?logos=` | `color` |
| Appearance | Layout | `layout` | `classic` · `widgets` | `?layout=` | `classic` |
| Appearance | Widgets | `widgets` | edited on My day | — | the default layout |
| Appearance | Calendar look | `calLook` | `dashboard` · `google` | `?cal=` | `dashboard` |
| Scenery | Background | `background` | `scene` · `plain` | `?background=` | `scene` |
| Scenery | Motion | `motion` | `on` (Ambient) · `off` (Still) | `?motion=` | `on` |
| Scenery | Sky | `skyTheme` | `time` (Time of day) · `plain` | `?skytheme=` | `time` |
| Scenery | Light sky | `lightSky` | `blue` (Pale blue) · `cream` | `?lightsky=` | `blue` |
| Scenery | Sky time | `skyPart` | `auto` · `dawn` · `morning` · `noon` · `afternoon` · `golden` · `dusk` · `night` | `?skypart=` | `auto` |
| Scenery | Sky weather | `skyWeather` | `auto` · `clear` · `drizzle` · `rain` · `storm` · `snow` | `?skyweather=` | `auto` |
| Scenery | Top row | `topRow` | `unified` (Curve) · `simple` · `brief` · `classic` | `?top=` | `simple` |
| Scenery | Day note | `noteStyle` | `timely` · `gentle` · `plain` | `?noteStyle=` | `timely` |
| Calendar | Past events | `pastEvents` | `hide` (Tuck away) · `show` | `?past=` | `hide` |
| Calendar | Event alerts | — | on / off, per browser (localStorage) | — | off |
| Calendar | Calendar width | `split` | calendar share, 35–70% | `?split=` | 56% |
| Privacy | Privacy mode | `privacy` | `off` · `on` (Hide details) | `?privacy=` | `off` |
| Privacy | Tab title | `tabTitle` | `counts` (Counts only) · `names` (With event name) · `off` | `?tabtitle=` | `counts` |
| Privacy | Ambient glance | `ambientGlance` | `names` (Names and times) · `times` (Times only) · `off` | `?glance=` | `names` |
<!-- settings-table:end -->

Preview-only parameters (never stored): `?now=14.5` (another hour), `?part=golden` (a sky part),
`?comms=preview|clear` (sample Messages), `?lat=&lon=&tz=` (another place), `?review=week` (open the weekly
review).

## Environment variables

All optional. Server-only unless the name starts with `NEXT_PUBLIC_`. [`.env.example`](../.env.example) has
each with a comment; [SETUP.md](SETUP.md) walks through the common ones.

| Variable | What it does |
|---|---|
| `DASHBOARD_USER_NAME` | name in the greeting (none when unset) |
| `DASHBOARD_TIMEZONE`, `DASHBOARD_LATITUDE`, `DASHBOARD_LONGITUDE` | fallback place and timezone before the browser shares its position |
| `DASHBOARD_ARC_FROM`, `DASHBOARD_ARC_TO` | this deployment's default day hours (6 and 22) |
| `DASHBOARD_BASE_URL` | the dashboard's own URL, for OAuth redirects |
| `DASHBOARD_FORCE_MOCK` | `true`: demo mode even with integrations set |
| `DASHBOARD_WEATHER_ENABLED` | `true` turns weather on alone; `false` keeps it off |
| `TODOIST_API_TOKEN`, `TODOIST_FILTER` | Todoist; which tasks count as today's (default `(today \| overdue)`) |
| `ICAL_URLS` | read-only calendar links, comma-separated |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Google Calendar + Gmail sign-in |
| `GOOGLE_OAUTH_PUBLISHED` | `true`: the Google app is published, so no 7-day sign-in warning |
| `GOOGLE_CALENDAR_EXCLUDE_IDS`, `GOOGLE_CALENDAR_COLORS` | leave calendars out; dashboard-only colors per calendar |
| `GMAIL_QUERY` | the personal inbox search for Messages |
| `GMAIL_TODO_LABEL` | the personal to-do label Clarify reads (default `@@TO-DO`) |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL`, `KV_REST_API_TOKEN`) | Redis for every server-side store; required on serverless hosts |
| `ALLOWED_HOSTS` | other host names the dashboard answers to away from Vercel |
| `DASHBOARD_PASSWORD_HASH` or `DASHBOARD_PASSWORD`, `DASHBOARD_SESSION_SECRET` | the optional built-in login |
| `DASHBOARD_TRUST_PROXY_HEADER` | the header an auth proxy sets after its sign-in |
| `DASHBOARD_ALLOW_PUBLIC` | `true` skips the protection check (dangerous) |
| `DASHBOARD_SECRETS_KEY`, `DASHBOARD_KEYS_IN_UI` | [keys entered in Settings](#keys-in-settings) |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | the AI day note |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | the OpenAI-compatible model for drafts and suggestions |
| `COMPOSIO_API_KEY`, `COMPOSIO_SLACK_ACCOUNT`, `COMPOSIO_WORK_GMAIL`, `COMPOSIO_SCHOOL_GMAIL`, `COMPOSIO_WORK_CALENDAR`, `COMPOSIO_SCHOOL_CALENDAR` | Slack, work and school channels |
| `COMPOSIO_WORK_TODO_LABEL`, `COMPOSIO_SCHOOL_TODO_LABEL` | the to-do label in those inboxes, for Clarify |
| `NOTION_TOKEN`, `NOTION_INTRAY_SOURCE` | the Notion in-tray for Clarify |
| `HEVY_API_KEY` | Hevy training on Health |
| `FATSECRET_CLIENT_ID`, `FATSECRET_CLIENT_SECRET`, `FATSECRET_CONSUMER_KEY`, `FATSECRET_CONSUMER_SECRET`, `FATSECRET_REDIRECT_URI` | FatSecret food database and diary |
| `NEXT_PUBLIC_HEALTH_REST_DAYS`, `NEXT_PUBLIC_NUTRITION_GOALS` | your rest days and nutrition goals (not secrets) |
| `DASHBOARD_MCP_TOKEN`, `DASHBOARD_MCP_READ_TOKEN`, `DASHBOARD_MCP_WRITES`, `DASHBOARD_MCP_REMOTE` | the MCP server for Claude |
| `DASHBOARD_MCP_CLIENT_ID`, `DASHBOARD_MCP_CLIENT_SECRET`, `DASHBOARD_MCP_PUBLIC_URL`, `DASHBOARD_MCP_APPROVE_URL`, `DASHBOARD_MCP_ONLY` | Claude chat's connector |

Set by the platform, never by you: `VERCEL`, `VERCEL_ENV`, `VERCEL_PROJECT_PRODUCTION_URL`,
`VERCEL_GIT_COMMIT_SHA`, `VERCEL_GIT_COMMIT_MESSAGE`, `VERCEL_GIT_REPO_OWNER`, `VERCEL_GIT_REPO_SLUG`
(hosting detection, the version line), `NODE_ENV`, `NEXT_RUNTIME`, and `DASHBOARD_STANDALONE` (the
Dockerfile sets it to build Next's standalone server).

## Scripts

```bash
npm run dev            # dev server
npm run build          # production build (runs the never-send check first)
npm start              # serve the production build
npm test               # vitest, src/**/*.test.ts
npm run lint           # eslint + the never-send check
npx tsc --noEmit       # typecheck (run `npx next typegen` first on a fresh checkout)
npm run docs:settings  # regenerate the settings table above
npm run llm:models     # list the model ids your LLM_* key can use
npm run email:profile mine|pull|push|show  # rebuild the AI's "how I handle email" profile (Gmail reads only)
npm run task:profile mine|pull|push|show   # rebuild the AI's "how I write tasks" profile (Todoist reads only)
npm run -s login:hash  # DASHBOARD_PASSWORD_HASH for the built-in login (reads the password from stdin)
```

## Deploying

This card shows real task names, calendar events and email subjects — treat
the live deployment like a password-protected personal page, not a public
site. The recommended setup is **two Vercel projects from the same GitHub
repo**, so every push updates both and neither has to be built or maintained
separately:

| | **Private** (you) | **Public demo** (anyone) |
|---|---|---|
| Env vars | All of them — `TODOIST_API_TOKEN`, `GOOGLE_CLIENT_ID`/`_SECRET`, `GOOGLE_REDIRECT_URI` (this deployment's own URL), `ANTHROPIC_API_KEY`, `LLM_BASE_URL`/`LLM_API_KEY`/`LLM_MODEL`, `DASHBOARD_*`, `UPSTASH_REDIS_REST_URL`/`_TOKEN` (or `KV_REST_API_URL`/`_TOKEN`) | **None of the above** — leave every integration var unset (or set `DASHBOARD_FORCE_MOCK="true"` to force it explicitly) |
| Behavior | Live data (see Integration phases above) | Frozen reference dataset — `isDemoMode` in `src/lib/config.ts`, `mock-data.ts` |
| Access | **Vercel → Project → Settings → Deployment Protection** — turn on Vercel Authentication or a password. Don't skip this; it's the only thing standing between the internet and your inbox. | Public, no protection needed |

Setup:

1. **Vercel → Add New Project**, import this repo, name it e.g.
   `morning-dashboard` (private). Add its env vars, set `DASHBOARD_BASE_URL`
   and `GOOGLE_REDIRECT_URI` to its real `https://…vercel.app` (or custom)
   domain, and turn on Deployment Protection — **Vercel Authentication is
   free and enough** (password protection needs a paid plan). One catch:
   its default scope (`vercel project protection enable <name> --sso`, or
   the dashboard equivalent) excludes your *production* domain/alias by
   default, protecting only preview deployments — widen it in the dashboard
   dropdown to include Production too, or the URL you actually visit stays
   open.
2. **Optional: add a public demo** as a second project from the *same* repo, name it e.g.
   `morning-dashboard-demo`. Add no integration env vars at all. Leave
   protection off.
3. Every push to `main` redeploys both — there's no separate "publish to
   demo" step. Other branches don't deploy (`vercel.json`), and each project
   counts against Vercel's daily deployment limit, so skip the demo unless
   you want one.
4. **Google token storage on a serverless host:** the private project's
   filesystem doesn't persist between invocations, so the default
   `.data/google-tokens.json` file store won't hold a connection. Add Redis
   from the **Vercel Marketplace** (Storage tab, or `vercel integration add
   upstash/upstash-kv`) to the *private* project only — it auto-injects
   `KV_REST_API_URL`/`KV_REST_API_TOKEN`, and `src/lib/google/tokens.ts`
   switches to it the moment those vars (or the `UPSTASH_REDIS_REST_*` pair,
   if you provision Upstash directly instead) exist. No code changes needed.
   Skip this if you're instead hosting on something with a real disk (Railway,
   Fly.io, Render, a VPS, a home server) — the file store just works there.
5. Visit `/api/auth/google` on the **private** deployment once, after
   Redis is wired up, to (re)connect.

Not on Vercel? [SETUP.md → Run with Docker](SETUP.md#run-with-docker) covers the image, Compose and its
optional Redis. The README's **Deploy** button creates the private project with Upstash Redis attached and
asks only for your timezone; add keys after protection is on.

**Protection check and the built-in login.** On a hosted address (Vercel, or a
Host from `ALLOWED_HOSTS`) `/api/auth/google` and Settings → Connections first
ask the deployment's own production and current addresses for
`/api/protection/ping` with no cookies (`lib/protection.ts`,
`lib/protection-check.ts`). A 401/403 or a redirect elsewhere passes; the
dashboard's own answer, or anything unclear, keeps Connect Google locked.
Not needed (and not probed) when the built-in login is on. Variables:
`DASHBOARD_PASSWORD_HASH` (from `npm run -s login:hash`) or
`DASHBOARD_PASSWORD`, plus `DASHBOARD_SESSION_SECRET` (32+ characters) for the
login; `DASHBOARD_TRUST_PROXY_HEADER` for an auth proxy;
`DASHBOARD_ALLOW_PUBLIC=true` skips the check (dangerous). With a login set,
`src/proxy.ts` refuses every page and API route without a valid session
cookie or the proxy header, except `/login`, `/api/login*` and the MCP
endpoints (they keep their own bearer/OAuth guards). See [SETUP.md §2](SETUP.md#2-lock-it-down-hosted-only).

### FatSecret application and food diary connections

Keep `FATSECRET_CLIENT_ID` and `FATSECRET_CLIENT_SECRET` in ignored `.env.local`
for food-database authentication. Those credentials do not delegate access to
an existing member's diary. Add its separate `FATSECRET_CONSUMER_KEY` and
`FATSECRET_CONSUMER_SECRET`, restart the dev server, and open
[Connect food diary](http://localhost:3000/health/connect/fatsecret). Sign in on
FatSecret's own website with the account where you log meals and approve access.
The default callback is `http://localhost:3000/api/auth/fatsecret/callback`;
set `FATSECRET_REDIRECT_URI` for your private hosted dashboard.

The server uses browser-bound, expiring, single-use request tokens and signs
requests with OAuth 1.0 HMAC-SHA1. Account tokens are encrypted using AES-256-GCM
with a key derived from the consumer credentials, stored in private Redis or
owner-only files under ignored `.data/fatsecret`. Changing those credentials
requires reconnecting. Vercel requires private Redis because its local disk is
not persistent. Never use `NEXT_PUBLIC_` or commit real environment values.

After authorization, Health loads today's meals and twelve weeks of daily
calorie/macro summaries. Historical meal details load when a date is selected.
Nutrition is cached in RAM for five minutes, never written to Redis/files or
localStorage. Missing entries remain unknown, not zero intake; today's records
are labelled logged so far. Food-diary access is read-only. Disconnect via the
connection page to remove saved tokens. Forced mock mode disables provider calls.

The application probe at `/api/health/fatsecret` returns no tokens; its saved
authorization flag is distinct from a verified diary read. The delegated flow
must be approved before actual personal nutrition can load. See the
[capability research and dashboard plan](fatsecret-integration.md).
