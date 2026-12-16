@AGENTS.md

# Morning Dashboard — project notes

- **Health page** (`/health`, 2026-11-07): `components/health/HealthDashboard.tsx`
  renders real Hevy training/strength plus browser-local check-ins. Only an
  unconfigured/forced demo shows sample training and sleep.
  The large scenic header/ambient clock stay on My day; Health starts with a
  compact title followed by `TodayActions.tsx`: today's weekday-matched Hevy
  routine, completed sessions, nutrition against daily goals, tappable
  water bottles with remaining user target, and a recovery check-in. Weekly
  status, timeline and progression belong below Patterns & progress.
  `workoutPlans` in the browser journal retains up to 90 dated choices. Never
  infer a prescribed daily workout from Hevy history or label an unlogged
  routine as completed. Today's nutrition link resets historical browsing to today.
  `lib/health-schedule.ts` matches weekday names/abbreviations in saved routines.
  Rest days come from `NEXT_PUBLIC_HEALTH_REST_DAYS` (`lib/owner-prefs.ts`, none by default); on one, hide
  the workout card without a matched routine or an actual session today. Weekly target is five distinct training
  days, not session count. Nutrition goals are user-provided (`NEXT_PUBLIC_NUTRITION_GOALS`, none by default),
  editable alongside optional carbs/fat. A versioned journal migration applies configured goals once while
  preserving later edits. Never put the owner's own numbers, schedule, names or places in code or docs.
  A full-width overall progression panel compares one matching-rep series per
  exercise with median percentage change, directional bars, and a training map.
  Overview visuals show sessions, strength direction, sleep, and energy.
  Individual lift charts expand on demand. `lib/health-progress.ts` owns the
  aggregation; sparse comparisons and coverage must stay explicit.
  Trends explain the status; earlier sessions, history and sources expand on
  demand. Keep shared typography, tokens, cards and row styles. `lib/health.ts` defines the view model,
  sample records, validation and 90-entry retention. localStorage
  `dashboard_health_v1` holds goals and dated check-ins. Never mix these with
  sample trend records. The read-only Hevy client lives in
  `lib/hevy/client.ts`: server-only GETs for workout count/history, routines,
  and exercise metadata. `HEVY_API_KEY` belongs only in gitignored `.env.local`
  and the private deployment. `/api/health/hevy` checks access without
  exposing the key or raw workouts; forced demo mode disables calls.
  `lib/hevy/data.ts` loads complete history, normalizes local dates, caches
  workouts in RAM for 5 minutes and templates for an hour, and labels stale
  reads (up to 24h). No disk/Redis workout storage. Strength compares the same
  exercise and rep count using actual dates; warm-ups/assistance are excluded.
  Keep empty/unavailable states distinct from demo. Sleep comes from manual
  check-ins in the connected view, not the sample curve. Nutrition and
  sleep/activity integrations are deferred. **Navigation** (2026-12-15): the left icon rail
  `DashboardNav` is archived (kept, not rendered); `.dashboard-content` takes the full width (`page-shell.css`,
  imported by `Footline`). The footer ⚙ ("Pages and settings", `SettingsPanel`) lists the other pages first
  (`placeLinks(here, query, from)` in `settings-registry.ts`: My day / Health / Settings minus the current one,
  44px rows, `CARRIED_PARAMS` kept, `?from=health` to Settings), focus moves in on open and back to the ⚙ on Esc.
  Health has "← My day" above its title (`PageBack.tsx`), like Settings' back link. One footer everywhere: `Footline` (`left`, `page`, optional `health`
  dot and `stamp`); only My day has the Connections dot and "Refreshed", since only it loads every source.

- **FatSecret** (`lib/fatsecret/client.ts`): server-only OAuth 2.0 app-token
  support with basic scope; credentials live in ignored `.env.local`. Never
  expose tokens through `/api/health/fatsecret`, which checks application auth
  only. Existing food diaries require separate OAuth 1.0 consumer credentials
  plus account delegation via `/health/connect/fatsecret`. Never create an empty
  API profile as a substitute for the existing account. The delegated flow uses
  browser-bound single-use request tokens and encrypted server token storage
  (`token-store.ts`), with private Redis required on Vercel. Capability research,
  API restrictions and the proposed nutrition UX are in
  `docs/fatsecret-integration.md`. `lib/fatsecret/data.ts` returns pending states
  without provider reads until authorization exists; then it reads today’s
  entries and twelve weeks of monthly daily summaries, cached in RAM for 5m.
  `ConnectedHealth.tsx` joins local calendar dates via `lib/health-timeline.ts`,
  displaying a navigable shared week and selected-day fuel/workout/check-in
  context. Historical meal details load on selection via the guarded day route.
  Do not persist nutrition in Redis/files/localStorage; only encrypted account
  credentials belong in the token store. Attribute FatSecret where data appears.
  `lib/nutrition.ts` defines the provider-independent nutrition model and optional
  user-set targets; only targets go into the local health journal, never meals.
  Preserve unknown versus zero and label today's intake as logged so far.

- **Privacy mode** (2026-12-10, ⚙ Privacy, ⇧P, `?privacy=on`, `settings.privacy` in the prefs cookie):
  `page.tsx` runs `redactDashboard` (`lib/privacy.ts`, pure) on the data before rendering, so names, places,
  senders, subjects, previews, project names, links, event ids (they hold the calendar's address) and AI
  triage/nudges never reach the browser. It keeps times, colors, kinds, counts, P1–P4, deadlines, due times,
  overdue days, channels and ages. "It's fine" keys are rewritten to the redacted names (`redactOkKeys`);
  events at identical times get "Busy", "Busy 2" so double bookings stay conflicts. Health renders
  `HealthPrivate` from `healthPrivateSummary` (counts only). On the client, `PrivacyProvider`/`usePrivacy`
  (`components/Privacy.tsx`) keeps details shut: Event/TaskDetail `open`, the task menu, drag, Add task,
  Ramble, Clarify, day review, reply queue, Waiting on, message rows. Detail routes call `rejectInPrivacy`
  (`lib/privacy-guard.ts`: cookie or the Referer's `?privacy=`, 423). `PrivacyControl` is the badge and the
  ⇧P listener. Any new field with people's text gets redacted there; any new detail route gets the guard.

- **Design decisions get logged.** When a change is a design/product choice
  (not just an implementation detail) — a new UI pattern, a behavior
  tradeoff, a naming/copy call, a security or architecture decision with
  user-facing consequences — add an entry to [`DESIGN_LOG.md`](DESIGN_LOG.md)
  (problem, decision, reasoning, alternatives, tradeoffs). It's kept
  separate from code so it reads as a standalone product narrative. Routine
  bug fixes with no real alternative don't need an entry.

- The UI started as a reproduction of the Claude Design source
  "Morning Dashboard v2.dc.html" (project `0e114d1c-17f4-4cf4-9af5-6e2d7e880dc0`)
  and its class names and stylesheet structure are still the base in
  `src/app/globals.css`. **Since 2026-10-27 it deliberately departs from the
  reference** (see `DESIGN_LOG.md`). Light and dark are **separate palettes**:
  light is "Clean daylight" (2026-10-29: canvas `#F6F5F1`, surface `#FFFEFB`,
  charcoal ink `#24262A`, sage accent, no blue; its page sky, clouds and
  near-opaque cards are the "clean daylight" block at the end of `globals.css`),
  dark is the warm near-black with teal. A second light palette, **Desert clay**
  (sand, terracotta accent, wine-crimson urgent), is opt-in via
  `settings.lightPalette` (⚙ Light palette, `?palette=clay`) → `data-palette` on
  `.morning`; its block at the end of `globals.css` only matches while light is
  showing and sets tokens on `:root` via `:has()` so popovers follow. Any new
  light-only hardcoded color needs a clay counterpart there.
- **Style "clean"** (the default since 2026-10-30, ⚙ Style, `settings.look`, `?look=clean`):
  `.morning--clean` layer at the end of `globals.css` — Todoist-like structure
  page-wide (bold sentence-case headings, hairlines, a colored bar as the only
  category marker, text buttons, flat cards). "cards" is the opt-in alternative.
- **Calendar look "google"** (⚙ Calendar, `settings.calLook`, `?cal=google`): `.morning--gcal` layer
  at the end of `globals.css` plus `lib/gcal-look.ts` (`cascade()`, `hourLabel`, `shortSpan`), applied
  in `DayCalendar` and `WeekStrip`. Default stays "dashboard".
- **Source logos** (2026-12-03): `SourceMark.tsx` puts a 14px full-color Todoist / Google Calendar logo
  (`public/icons/todoist.svg`, `google-calendar.svg`) before the task and calendar headings; on by default,
  ⚙ Source logos (`settings.sourceLogos`, `?logos=off`) → `data-logos` on `.morning` hides them.
- **Widgets layout (prototype, 2026-12-11):** ⚙ Layout (`settings.layout`, `?layout=widgets`, default classic)
  swaps the Messages strip, `SplitColumns` and `WeekStrip` for `WidgetGrid.tsx`: a fixed 12-col grid, 72px
  rows; each `Placement` has its own x/y/w/h and nothing reflows (`lib/widgets.ts`: `fits`, `moveTo`,
  `resizeTo` stop at neighbours; `parseLayout` places old order-only layouts). Saved as `settings.widgets`.
  Editing: sticky bar, blueprint cells + drop preview, pointer gestures measured from their start in page
  coords (no feedback loop), edge handles, size menu, gallery, "−" with `offerUndo`. Messages is a widget
  (`MessagesStrip widget`, needs comms). Phone width: reading order, 2 columns, no editing; widgets
  with min width ≥3 always span both (`narrowSpan(w, id)`).
  **Forms:** `widgetForm(id, w, h)` → `data-form` tokens + `useWidgetSize()` (`WidgetSize.tsx` context):
  calendar agenda/row/day/ahead (`CalendarWidget.tsx`, `lib/calendar-agenda.ts`), tasks short/narrow/wide/list,
  messages strip/compact/full/narrow; CSS in "WIDGET FORMS" at the end of `globals.css`. A new size rule
  needs a form, not a squeeze.
- **Join + unanswered invites** (2026-12-16): the Now/Next readout shows a Join pill (`vcal__join`) from 10 min before a
  meeting with a call link until it ends; `j` does the same (not in fields/dialogs). `joinTarget` (`lib/meeting-link.ts`)
  picks the readout's event or the call starting next ("Join Standup"); links come only from `meetingLinkOf` /
  `safeMeetingLink` (https, known meeting hosts). `AgendaEvent.response` is your own answer; `needsAction` is like `free`:
  every busy-time read uses `takesTime` (`lib/event-status.ts`), drawn hatched (`vcal__event--invite`), still in the
  readout. The card's Yes/No/Maybe has undo (PATCH `rsvp: "needsAction"` restores an unanswered one).
- **Hiding banners:** × on an all-day banner hides it from `DayCalendar` only (`lib/banner-state.ts`,
  localStorage `dashboard_hidden_banners`, 90 days, with undo). Never writes to Google.
- **All-day events**: `getAllDayEvents()` → `DashboardData.allDay` (banners in `DayCalendar`), and
  `allDay: true` entries (start 0, end 24) in `WeekDay.events`. Never put them in `agenda`: conflicts,
  next-up and free gaps read it.
- **Marker vs. text colors:** `--mark-*` tokens (negative/warning/neutral/
  meeting/focus/personal) are bright hues for non-text marks only — bars,
  dots, light tints. Text uses the darker readable tokens (`--negative`,
  `--ink-soft`, …). Each light palette and dark sets its own `--mark-*`.
- **Filled buttons** (2026-12-10): label in `--surface`, never `#fff`; fill via `--btn-fill`; hover is
  `--btn-fill-hover` (the fill mixed 14% toward `--ink`), never `brightness()` or a `--surface-2` swap.
- **Google Calendar colors:** each event's own `colorId`, else its calendar's
  `backgroundColor` (snapped by hue), becomes `AgendaEvent.color` — a family
  name (`src/lib/event-colors.ts`), never Google's hex. Blocks carry it as
  `data-color` and the page paints it with `--ev-<family>` (light and dark
  sets in `globals.css`). It overrides the meeting/focus/personal color only;
  `kind` still drives labels and "where" text.
  `GOOGLE_CALENDAR_COLORS` (`config.google.calendarColors`, "Name=family,…" by calendar id or name)
  overrides a calendar's color on the dashboard only — the env keeps the viewer's calendar names out of
  the repo. There's no legend: it was removed on 2026-11-01 because calendars don't match categories. 12/8/6px radii; no card shadow in dark,
  two soft levels in light (`--shadow` cards, `--shadow-pop` popovers); light
  secondary text held to ~6–8:1 for daylight; selected chips carry a border +
  bold, not tint alone; a flat day-arc band, a global accent-colored focus ring, and **Solid is the default surface** (Glass is opt-in under ⚙ →
  Surfaces). Function over polish: nothing decorative may push actionable content
  off the first screen. Don't "restore" the reference tokens.
- Additions **not** in the static reference, kept token-only (see the marked
  sections at the end of `globals.css`): the ⚙ `SettingsPanel`, per-card empty
  states (`.card__empty`), the `StaleTag` "Sample" marker, the day-arc overlap
  cascade (`.arc__event--stacked`; `layoutOverlaps()` in `format.ts`),
  narrow-block labels (`.arc__event--tight`; `placeSideLabel()`), the arc's
  "Expand" zoom (`.dayarc--expanded`, on by default; `expandedHourPx()`, drag-to-pan
  via `useDragPan`, remembered in localStorage), and the opt-in **glass surfaces**
  (`.morning--glass`, `settings.surface`; a layer at the end of `globals.css`
  driven by `--glass-*` tokens and `:root:has(.morning--glass)`; falls back to
  solid under `prefers-reduced-transparency` / `prefers-contrast: more`).
- **"What did I miss?" layer** (all pure logic is server/client-safe):
  - `AttentionStrip` (`src/lib/attention.ts`): conflicts, tight turnarounds (<10
    min), overdue tasks (one rolled-up line, its chip opens the day review; `Task.overdueDays` is date-based, set
    in `todoist.ts`), replies. One line beside the heading: `attentionChips()` rolls
    them into a count per kind (`.attn__chip`; a colored bar in clean, a dot in cards).
    Reply chips open `ReplyQueue` (Reply in Gmail, Wait a day, one-click "Reference files" when that label exists (`lib/quick-file.ts`), Move, Trash); a chip
    with several conflicts lists them first (`ChipItems`).
    The same meeting on two calendars (`sameMeeting`) isn't a conflict.
    "It's fine" on a conflict/tight item (`okKey`, dated today) is shared across devices:
    `POST /api/conflicts/ok` → `lib/conflict-ok-store.ts` (Redis set per day, 2-day expiry, or
    `.data/ok-conflicts.json`), read back as `DashboardData.okConflicts` and merged with the
    browser's own copy (`lib/conflict-state.ts`). Private deployments only; never writes to Google.
  - **Messages / Composio (2026-12-03):** when `features.composio` (`COMPOSIO_API_KEY`), `MessagesStrip`
    replaces `AttentionStrip`: Slack + work/school Gmail (`lib/composio/`) + personal `replies`, one list
    (`lib/messages.ts`), opening in place into a card. **Unfiltered since 2026-12-10:** every inbox
    conversation shows (read or unread; personal leaves out Gmail's Promotions and Social tabs,
    `in:inbox -category:promotions -category:social newer_than:14d`, work/school take all of `in:inbox`), newest first (`sortMessages` by
    `Message.at`; `sortByUrgency` only for the MCP's focus), one row per thread; caps are volume only (personal
    newest 100 via `MAX_REPLIES`, metadata read 10 at a time; Composio 50 per inbox). `looksLikeBulk`/`looksBulk`
    only set `bulk`, which keeps a row out of background AI triage. Never add a filter beyond those tabs that hides
    inbox mail. Conflicts/tight go to `DayCalendar`'s header
    (`CalendarAlerts`), overdue to `TaskList`'s (`OverdueChip`). Work/school calendars merge into
    `agenda`/`allDay`/week via `mergeAgendas` (`lib/calendar-merge.ts`, uid+start or name+start+end; own
    copy wins); they have no `id`, so they're read-only. Every Composio call passes `assertAllowed`
    (`composio/allowlist.ts`) and goes through Composio Connect's MCP endpoint (`composio/client.ts`,
    `x-consumer-api-key` = the `ck_` Connect key; `mcp.ts` unwraps, and a `data_preview` answer is an
    error, so keep reads small): reads, Slack read cursor, Gmail INBOX/UNREAD only (per message, or per
    thread via `GMAIL_MODIFY_THREAD_LABELS`) — never add a send/post/draft/delete tool. Archive takes the
    whole conversation (`Message.threadId`; `archiveThread` for personal), like Gmail's button. Writes: `POST /api/messages/action` (`parseAction`). Later/Mark read/Make task hide
    rows via `reply-state` (personal by message id, others by `Message.key`). `?comms=preview` = sample rows.
    Row text is the message's own preview (`Reply.snippet` for personal). Clicking a row opens the whole message
    in place (`MessageFull.tsx`, 2026-12-07): `GET /api/messages/full` (`parseFullRequest`, `rejectCrossSite`) loads
    personal mail via `getMailConversation` (`googleFetch`, thread or message) and work/school/Slack via
    `composio/full.ts` (read tools only; a too-large thread falls back to the one message, read as metadata
    headers then a `rfc822msgid:` `GMAIL_FETCH_EMAILS` search without payload, since a full MIME fetch is too big; Slack thread from
    `Message.threadTs`, parsed from the permalink). Pure shaping in `lib/full-message.ts`; rendered as text only
    (`linkify`), never provider HTML. Background triage covers Composio
    rows too (`messageTriageInputs`: preview text only, keyed by `Message.key`) and returns a `summary`;
    `attachTriage` puts it on rows as the "AI" line. `llm/client.ts` reports redirects/HTML as unavailable.
    **All clear** (2026-12-15, `MessagesClear`): nothing waiting is one quiet line beside the heading — a small
    check, "All clear", and the channels in `DashboardData.channels` (read this render; a failed Composio read is
    left out) as muted text "Work · School · Personal". No chips or logos (owner found them distracting). Same
    bar height; a one-time settle when the last row clears in the tab. Taller widgets add a centered check.
    `?comms=clear` previews it without touching real messages.
  - **Back-to-back runs** (2026-12-16, C20): `meetingRuns()` in `attention.ts` (3+ meetings, each <10 min after
    the run so far; overlaps chain). One `run` item per run replaces the tight pairs inside it; its chip is
    "3 back-to-back 1–4pm" (`compactSpan`), opens `ConflictCard`, "It's fine" by `okKey`. `DayCalendar` draws a
    `.vcal__run` bracket. Never books or moves anything.
  - **Deadlines at risk** (2026-12-16, C75): `lib/deadline-risk.ts` (`deadlineRisk`, `freeMinutesByDay`): deadline
    within 2 days with no due date on/before it, or duration (else 30 min) > free time until wind-down. Fed by
    `data.tasks` + `DashboardData.deadlineTasks` (`getDeadlineTasks`, Todoist `deadline before: in 3 days`).
    Rows get "at risk"; `AtRiskChip` (`AtRisk.tsx`) sits beside `OverdueChip` in `.card__alerts`; `buildAttention`
    takes `atRisk` (kind `risk`). Warns only.
  - **Later, task+archive, safer AI** (2026-12-16): Later is a split button (`lib/later.ts`, pure, tested): one
    click = tomorrow at `settings.dayStart`, ▾ for This afternoon / Tonight / Next week, toast states the real
    return time (`laterToast`). Snoozes are hide id → epoch ms on the server (`later-store.ts`: Redis
    `dashboard:later` or `.data/later.json`; `GET|POST /api/messages/later`, `rejectCrossSite`, `validLaterKey`,
    `validUntil`), mirrored in localStorage `dashboard_later` (`laterReply`/`cancelLater`/`syncLater` in
    `reply-state.ts`); sample rows stay local. An ended snooze shows "Back from Later" at the top for 2 days
    (`useReturnedIds`). Email "Make task" offers "Add task and archive" (archives the thread, undoable) and
    "Add task only"; the description links back. AI never gets a one-click archive for a real person's mail
    (`oneClickAllowed` in `lib/triage-safety.ts`, used by `ReplyQueue`); fail toward "person".
  - **Waiting on others** (`lib/waiting.ts` `pickWaiting`, `getWaiting()` in `gmail.ts`, `DashboardData.waiting`):
    sent threads with my message last, 2–21 days old, that asked something. The chip opens `WaitingList`;
    Later/Done reuse the reply snooze (thread ids), with undo. Gmail reads only.
  - Reply visibility is shared client state in `src/lib/reply-state.ts`
    (session-cleared + "Wait" snoozes in localStorage `dashboard_snoozed`, 24h);
    `EmailList`, the strip and the queue all filter by it. Snooze never touches Gmail.
  - Day arc: free-gap labels, red conflict marks, Now/Next readout
    (`freeSpans`/`conflictSpans`/`upNext` in `attention.ts`).
  - `WeekStrip` (`src/lib/week.ts`): today + 6 days, booked hours and tasks due
    (six extra `getAgenda` calls + one Todoist query, all fail-soft; `week` is
    null when neither source is live). "Heavy" = booked + 30 min/task ≥ 6h.
  - Focus timer (`Focus.tsx`): local only (localStorage `dashboard_focus`), start
    from a task's editor ("Focus on this"; the calendar's "Focus 25" button was removed
    2026-11-07); shows in the arc header, as a block,
    and in the tab title. Writes nothing to Google or Todoist.
- **AI (any OpenAI-compatible chat API, e.g. a campus or self-hosted one)** — `LLM_BASE_URL`,
  `LLM_API_KEY`, `LLM_MODEL` in gitignored `.env.local` (private deployment env
  only; **never** the public demo, never `NEXT_PUBLIC_`). `features.llm` +
  `features.google` gate it (`DashboardData.ai`). Rules for any new AI route:
  use `guardAi()` (`src/lib/llm/guard.ts`: fail closed, same-origin, hourly cap),
  call the model only through `src/lib/llm/client.ts` (no logging, generic
  errors, input cap), validate model output on the server, require a human click
  before any write, send the minimum data. Don't pass `temperature` (the model
  rejects it) and keep token budgets generous (they include hidden reasoning).
  Features: `POST /api/replies/[id]/draft` (+ `/save` → Gmail *draft*, never
  sends; `gmail.modify` already covers drafts), `POST /api/plan/suggest`
  (validated by `schedule-validate.ts`; each suggestion needs its own Block), and
  `POST /api/tasks/[id]/assist` (Task Assist in the task menu, `lib/llm/assist.ts`:
  actionable title / subtasks / tips, validated by `parseAssist`; applying one is
  a normal task write — PATCH content/description, or POST /api/tasks with `parentId`), and
  `POST /api/tasks/ramble` (Ramble, `Ramble.tsx` + `lib/llm/ramble.ts`: browser speech → text →
  tasks with date/time/P1–P4/project, validated by `parseRamble`; the user reviews and clicks Add).
  `POST /api/replies/triage` (AI triage in `ReplyQueue`, `lib/llm/triage.ts`: one call for the
  queue, one suggestion per email: trash / task / reply / file / leave + a reason, validated by
  `parseTriage`, labels checked against the live Gmail list; applying one is the existing
  trash/move route, task form (auto-filled) or drafter). Its few-shot "how I handle email"
  profile (`lib/llm/email-profile.ts`) lives in Redis (`dashboard:email-profile`) or the
  gitignored `.data/email-profile.json`, **never** in the repo; `npm run email:profile
  mine|push|show` rebuilds it (mining is Gmail GETs only).
  **Background triage** (`lib/llm/background-triage.ts`): each render reads stored results
  (`storedTriage` → `DashboardData.triage` / `.nudges`, no model call); `page.tsx` then runs
  `fillTriage` in `after()` for anything new — every reply-queue email and every Waiting on thread
  (`lib/llm/nudge.ts`: follow up or let go, with a pre-written follow-up; Waiting carries `lastId`,
  the message the draft replies to). Store: `lib/llm/triage-store.ts` (Redis `dashboard:triage:*`
  or `.data/triage.json`, 3 days, model output only; pure helpers in `triage-keys.ts`). Capped at
  60 background calls/hour per instance. The queue seeds from it (`seedTriage`/`cachedTriage`), so
  it opens filled in; `/api/replies/triage` is the fallback and writes to the same store.
  `npm run llm:models` lists model ids.
- **Dashboard MCP** (`POST /api/mcp`, 2026-12-04): a stateless MCP server for Claude, read-only.
  `lib/mcp/protocol.ts` is a hand-rolled JSON-RPC handler (initialize, ping, tools/list, tools/call;
  JSON answers, no SSE or sessions; no SDK dependency). `lib/mcp/access.ts` fails closed: no
  `DASHBOARD_MCP_TOKEN` → 404; on Vercel also needs `DASHBOARD_MCP_REMOTE=true`; a foreign `Origin` → 403;
  `Authorization: Bearer` compared in equal time → 401. Tools in `lib/mcp/tools.ts` (`get_today`,
  `get_messages`, `get_week`, `get_tomorrow`, `get_health`, `get_clarify_queue` — the Saturday batch:
  `loadClarifyQueue` in `lib/clarify-queue.ts`, shared with `/api/clarify`, shaped by `clarifyQueueView` with a `how` note) call the page's own loaders; shapes are pure in
  `lib/mcp/views.ts`. Rules: a slice that isn't `live` returns nothing plus a note (never sample rows);
  third-party text carries `THIRD_PARTY_NOTE`; unexpected errors stay generic. Browser-only health
  check-ins aren't reachable. `get_focus` (`lib/mcp/focus.ts`, pure `rankTasks`/`fitInto`) ranks tasks
  (overdue > deadline > due within 3h > priority; 30 min when unplanned) and suggests, never books.
  Writes only with `DASHBOARD_MCP_WRITES=true`: Todoist create/update/complete/reopen (+ `list_projects`),
  no delete. They share the task routes' checks (`lib/tasks/validate.ts`) and apply step (`applyTaskEdit`);
  args map in `lib/mcp/task-args.ts` (P1–P4; `fromMessage` adds a server-written source line). Any new write
  tool must reuse an existing route's logic and guards, never send, and never book calendar time.
  **Claude as the AI** (`lib/mcp/ai-work.ts`, pure rules in `ai-work-plan.ts`; local token only, no write switch):
  `get_ai_work` gives pending Clarify/triage/nudge batches with the dashboard's own prompts (`buildClarifyPrompt`,
  `buildTriagePrompt`, `buildNudgePrompt`); `save_ai_suggestions` checks the answer with the matching parser and
  only for items waiting now, then writes the triage store (Clarify as raw `c:<id>` entries, re-checked by
  `parseStoredClarify` when served). `/api/clarify/suggest` serves kept suggestions first, keeps its own, and
  returns kept ones with an issue when the model fails. `storedTriage` reads without `features.llm`.
  **Claude first, the `LLM_*` model as backup:** entries Claude saves carry `by: "claude"`. The dashboard's own model fills
  gaps at once but saves only through `writeFallback` (`triage-store.ts`), which never overwrites a Claude entry;
  `get_ai_work` treats an unmarked entry as still pending, so Claude replaces it on its next run.
- **AI line screen + draft placeholders** (2026-12-16, C73/C74): `lib/llm/summary-guard.ts` (pure) drops a model summary
  or reason with a phone/link/address the message lacks, urgent security/payment words, or (summaries) a repeat of the
  preview; used by `parseTriage`, `parseNudge(text, source)`, `parseClarify`'s reason and `attachTriage` (against the row's
  own text). A held summary is stored as `summaryHeld` so it isn't re-asked. The row's "AI" kicker reads "AI summary · may
  be wrong" (`AI_LINE_NOTE`). `lib/draft-placeholders.ts` (`findPlaceholders`) blocks saving a draft with `[…]`, `{name}`,
  TODO and the like: `DraftGaps` lists them under both draft editors and `/draft/save` answers 422. Any new AI text line
  or draft save goes through these.
- **MCP access log + read token** (2026-12-16, C66): `route.ts` wraps each tool (`watched`) and appends a content-free
  entry (`lib/mcp/access-log.ts` pure: time, tool, `via` token/read/chat, ok, `write`, a Todoist write's `taskId`) to
  `access-log-store.ts` (Redis list `dashboard:mcp:log`, 200, 14 days, or `.data/mcp-log.json`). Settings → Connections
  shows the last 20 (`McpCallLog`, `loadMcpLog`). `DASHBOARD_MCP_READ_TOKEN` → `via: "read"`, checked before the main token,
  and `toolsFor("read")` is reads only. Never log arguments, results or text.
- **Export / import** (2026-12-16, C82, About & advanced → `BackupRow.tsx`, pure `lib/backup.ts`): one JSON of the
  `dashboard_prefs` settings plus the `LOCAL_PARTS` localStorage keys. Import checks each part with its own parser,
  previews changes in words (never stored keys), merges (never removes), reloads, and offers Undo from sessionStorage
  `dashboard_import_undo`. A new `dashboard_*` key the page reads gets a `LOCAL_PARTS` entry with a check.
- **Learning loop** (2026-12-11, `lib/llm/ai-feedback.ts` pure, `ai-feedback-store.ts`, `/api/ai/feedback`, client
  `lib/ai-feedback-client.ts`, UI `AiLearned.tsx`):
  - **What's recorded.** Acting on a Clarify or Messages suggestion records kept, or a correction (`{source, item, suggested, chosen}`).
    - Clarify compares `rowSummary` with `choiceSummary`.
    - Messages uses `triageVerdict` in `lib/messages.ts`.
  - **Where it's kept.** Redis `dashboard:ai-corrections` and `dashboard:ai-score` (or `.data/`), 60 per list, 60-day keep, no message text.
  - **Prompts.** `readCorrectionsBlock("clarify"|"triage")` joins every Clarify and triage prompt (dashboard and MCP).
  - **Weekly fold.** The re-learn task folds the corrections into the profiles: `task:profile show` / `email:profile pull|show`.
  - **Visible.** The Clarify pill shows the week's score and lists lessons, with Forget.
  - **The "Or" row.** Under Accept and Change, it has one-click alternatives and letter keys (`QUICK_KEYS`).
  - **Outcome colors.** `.oc--<outcome>` at the end of `globals.css` uses `--ev-*` hues, for marks only.
- **Email is archived, never deleted** (2026-12-11):
  - `no-send.ts` `isGmailDelete` refuses trash, untrash, batchDelete, and DELETE on messages and threads, via `googleFetch`.
  - `check-no-send.mjs` refuses code naming them (tests excepted).
  - The triage action is `archive`: `triageAction` maps the old "trash".
  - Clarify's email let-go is `archiveTodoThread`; the thread route has no trash action.
  - The reply queue uses `archiveReply`.
- **Task style** ("how I make tasks"): `lib/llm/task-style.ts` (pure: profile, corrections, `taskStyleBlock`, capped
  at `MAX_STYLE_CHARS`) + `task-profile.ts` (Redis `dashboard:task-profile` / `dashboard:task-corrections`, or
  `.data/`). Every prompt that writes a task appends it (Clarify, MCP `get_ai_work`, Ramble, Task Assist except tips,
  email → task; `{ priority: false }` where the prompt isn't P1–P4). Clarify posts a correction to
  `POST /api/clarify/learn` when a suggested task is saved changed. `npm run task:profile mine|pull|push|show`
  (Todoist GETs only). Never in the repo. `planWaiting` takes the new "I'm waiting on …" title.
- **Claude chat MCP sign-in** (2026-12-06, `lib/mcp/oauth.ts` pure, `oauth-store.ts` Redis/`.data`): OAuth for a custom
  connector. An MCP-only Vercel project (`DASHBOARD_MCP_ONLY=true`, and any request for `DASHBOARD_MCP_PUBLIC_URL`'s host,
  `mcpOnlyPath` in `proxy.ts`) serves `/api/mcp`, `/api/mcp/oauth/authorize|token`, `/.well-known/oauth-*`. `authorize` → the
  private deployment's `/mcp/approve` (behind Vercel Auth) → `POST /api/mcp/oauth/consent` (Origin required) → one-time code
  to `REDIRECT_URIS` only. Tokens hashed, grant-bound; `POST /api/mcp/oauth/revoke` (Connections "Disconnect") deletes the
  grant. `mcpAccess` returns `via: "token"` (Claude Code) or `check` (chat bearer); `toolsFor("chat")` is reads only. Never
  add dynamic registration, a non-Claude redirect, or remote writes without a design entry.
- **Settings page** (2026-12-11, `/settings` and `/settings/<section>`, `components/settings/`): a section list
  (General, Appearance, Scenery, Calendar, Privacy, Connections, About & advanced) beside the open section; on
  phones `/settings` is the list and a section its own screen. It renders in the same shell as My day and Health
  (`.morning` + data attributes, page scene, `.card`s, `rq__btn` buttons,
  footer); its CSS block only lays them out, so never give it styles of its own. Every setting is defined once in
  `lib/settings-registry.ts` (section, label, one-line description, options, URL params, `pages`, `quick`,
  `when`/`hiddenNote` for options that only show when another is set); a new setting goes there, and its test
  checks each option against `parseSettings`. Rows show "Set by this page's link" when a query param pins them
  (`pinnedByUrl`). Per-section "Reset to defaults" drops the section's fields from the cookie (`resetSection`,
  `replacePrefs`), never writes defaults, and offers Undo. The footer ⚙ (`SettingsPanel.tsx`, My day and
  Health, `page` prop) is a quick menu from `quickSettings(page)` plus "All settings…"; links carry
  presentation params (`carriedQuery`) and `?from=health`. Event alerts stay in localStorage (`EventAlertsField bare`).
- **Connections** (Settings → Connections, `ConnectionsSection.tsx`, pure rows in `lib/connection-rows.ts`,
  server loaders in `lib/settings-connections.ts`): one row per source (`SOURCES`, incl. Hevy, FatSecret, Notion)
  grouped, with state (working/ready/signin/problem/off/missing/demo), last read, what it powers, and setup:
  env-only sources list variable names with a copy button (never values); Google has Connect / Reconnect /
  Disconnect (`/api/auth/google?return=settings` → callback returns to Settings via the `gdash_oauth_return`
  cookie; Disconnect POSTs `/api/auth/google/logout` after an inline confirm); FatSecret links to
  `/health/connect/fatsecret`. It never reads the services: renders record what they saw in memory
  (`lib/connection-record.ts`: `recordLoad` in `dashboard-data.ts`, `recordHealthReads` on Health). The footer's
  `ConnectionsLink` keeps the ok/warn/bad dot (`DashboardData.connections`) and opens the section. About &
  advanced (`AdvancedSection.tsx`) shows the commit (`versionInfo`), storage, MCP and its last call
  (`lib/mcp/last-call.ts`) and Claude chat's Disconnect. Switches write `settings.off` (cookie only);
  `dashboard-data.ts` reads through its `use` map, so an off source is never fetched. Any new source gets a
  `SOURCES` row; one read on My day also gets a `CONNECTION_KEYS` entry and goes through `use`, never `features`.
- **⌘K menu** (2026-12-11, `CommandMenu.tsx`, pure `lib/command-menu.ts`): ⌘K/Ctrl+K on every page (mounted in `Footline`)
  or ⚙ → "Search settings…" (`openCommandMenu()`). Pages, sections, settings and choice values from the registry; a setting
  navigates to `/settings/<section>#set-<key>` and `flashRow` focuses/highlights it; a value sets the cookie with Undo.
- **ConfirmDialog** (2026-12-11, `components/ConfirmDialog.tsx`, `.cdialog` in `globals.css`): the one confirm for actions
  that can't be undone (Disconnect Google, Disconnect Claude chat, remove a saved key). Native modal `<dialog>`, focus
  on Cancel, Escape/backdrop cancels, stays open while busy and shows errors inside. Reversible writes keep Undo instead.
- **Keys in Settings** (2026-12-11, phase 2, `lib/keys/`): Todoist, Hevy, Notion, the AI model and Composio keys can be
  entered in Settings → Connections (`KeyForm.tsx`, `POST /api/settings/keys`). Only `KEY_VARS` (`fields.ts`); the
  environment always wins (`inEnvironment`). Write-only: the page gets "saved · when", never a value. Each save is checked
  with one read-only call first (`check.ts`; Composio isn't). AES-256-GCM (`seal.ts`) under `DASHBOARD_SECRETS_KEY`, in
  Redis `dashboard:keys` or `.data/keys.json`. Off without that key; on Vercel also needs `DASHBOARD_KEYS_IN_UI=true` and
  Redis (`keysAvailability`). `instrumentation.ts` loads them at startup onto `globalThis` (`overlay.ts`); `syncKeys()`
  (page renders, Settings, the route) picks up another instance's save within a minute. `config`'s key fields and
  `features` are getters and `isDemoMode()` is a function, so a save applies at once; never cache them in a module const.
- **Clarify** (`Clarify.tsx`, opened by a faint "Clarify" in the task card's footer, shown only when
  `DashboardData.clarifyCount` is above zero, with no count on the page): while open (`lib/clarify-open.ts`),
  `ClarifySwap` replaces the calendar and task cards with one wide card (2026-12-06): a sticky list of every item
  (status in words from `rowStatus`, `lib/clarify-view.ts`) beside the open item, any order, J/K/S to move.
  **Suggestion first** (2026-12-09): the item leads with a "Suggested" card (`describeSuggestion`: headline,
  facts, extras, what happens to the source) and Accept (`acceptLabel`) / Change (A / C keys); `blocker()` turns
  Accept into "Fill in the rest" when something's missing. Change, or no suggestion, opens one "What is it?"
  choice holding every outcome, each with its own fields and button; no scroll box inside the card.
  "Accept all ready (N)" asks once, then applies every row `batchReady` accepts (no question, a home, a full
  time; never reply or delete) via `applySuggestion`, the same writes as the form, with one undo. Items are Inbox tasks
  (`getInboxTasks`: no subtasks or repeating tasks) and threads under `GMAIL_TODO_LABEL`
  (`config.google.todoLabel`, default `@@TO-DO`; `getTodoThreads`, threads not messages).
  `GET /api/clarify` lists, `GET /api/clarify/message/[id]` loads the text,
  `POST /api/clarify/thread/[id]` clears/files/trashes the thread. `POST /api/clarify/suggest`
  (`lib/llm/clarify.ts` sends; the pure prompt and `parseClarify` are in `clarify-parse.ts`, six items per
  call) fills the form; writes are clicks
  on the normal task/event routes. An item leaves only with a real home: a project other than
  Inbox (`Project.inbox`), the calendar, a label, or finished. Skips last for the session.
  The model may return `ask` (one question, 2–4 choices) beside its best guess; an answer re-runs that
  item alone with `answers` (the route refuses answers on a multi-item request), kept in `<my_answers>`
  after `<item>`, never inside it; prompt text has `<`/`>` stripped. `MAX_ROUNDS` (3) then forces a guess.
  `/api/clarify` and `/suggest` return `issues` (SourceIssues), never a vague partial flag. Demo mode
  serves `lib/clarify-sample.ts` items, canned suggestions and sample projects in `/api/tasks/meta`.
- **Clarify fields** (phase 2): suggestions also carry `sectionId`, `taskLabels`, `duration`, `deadline`,
  `waiting {who, followUp}`, `calendarId` (from `ClarifyChoices`: real sections/labels/writable calendars only) and
  `clash` (server-computed by `clashWith` from `getAgenda`, never from the model; `GET /api/events/day` re-checks in the
  form). Writes go through `planTaskEdit`/`planWaiting` (`clarify-batch.ts`), which return the patch and its exact undo;
  labels are only added. `POST /api/events` takes `calendarId`, checked against `listWritableCalendars()`.
- **Clarify extras** (phase 3): `ClarifySuggestion.also` holds up to `MAX_EXTRAS` (2) `ClarifyExtra` tasks/events
  (`parseExtras`: events need a full time; none for trash). `makeExtras` in `Clarify.tsx` writes them *before* the main
  outcome, once (`extrasMade` ref), and the main failing takes them back; one undo covers all. `batchReady` needs every
  extra ready; `markClashes` checks extra events too.
- **Clarify accounts** (phase 4): `getAccountTodo(channel)` (`composio/data.ts`) lists work/school threads under
  `todoLabelName()` (`COMPOSIO_*_TODO_LABEL`, else `GMAIL_TODO_LABEL`) as `ClarifyItem`s with `account` + `url`
  (`accountTodoItems`, preview text only). `outcomesFor` limits them to task/event/done. The thread route takes
  `account` and only `clear`/`archive`/`restore` (`setAccountTodo`); `assertAllowed`'s `todoLabel` lets that one
  `Label_N` change on `GMAIL_MODIFY_THREAD_LABELS`. No drafts, filing or trash in those inboxes.
- **Clarify notes** (phase 6, `lib/notion/`): the Notion in-tray is the data source `NOTION_INTRAY_SOURCE` (Notes)
  where its status is Inbox, read with `NOTION_TOKEN` (an internal integration; `features.notion`). Names come from
  the schema (`readNoteSchema`). `ClarifyItem` kind `"note"` keeps `noteType`/`noteProjects` for undo; outcomes are
  task/event/file/done/trash, where file is `ClarifySuggestion.notion` (an in-tray type, maybe a project). Writes go
  through `POST /api/clarify/note/[id]` (sort/restore/trash/untrash → `setNote`, parent checked first). Every call
  passes `assertNotionAllowed`: no page creation, moves, deletes or content edits. Notes are never stored.
- **Clarify session** (phase 7, `lib/clarify-session.ts`): Later / L hides an item until tomorrow in localStorage
  `dashboard_clarify_later` (`readLater`/`addLater`, 200 max, undo); never writes to Todoist or Gmail. The end screen
  groups the session's results with `sessionSummary` (toast texts; `BATCH_RESULT` names bulk-applied outcomes).
- **Resume note + done today** (2026-12-16): stopping a Focus session started from a task (`Session.taskId`) or the task
  menu's "Where I left off…" sets `askResume` (`lib/resume-prompt.ts`); `ResumePrompt.tsx` at the top of the task card
  saves one line as the description's first line behind `RESUME_MARK` (`lib/resume-note.ts`: `withResumeNote`,
  `resumeNoteOf`) via PATCH, with undo; Skip/Esc writes nothing; the row shows it (`.task__resume`). `getDoneToday`
  (`tasks/todoist.ts`, completed-by-date between the local midnights, `pickDoneToday` in `lib/done-today.ts`) →
  `DashboardData.doneToday` (soft; privacy keeps the count, not names): the footer's faint "N done today" list (read
  only) and the night review's "Today in review" opening.
- **Day review** (`DayReview.tsx`, `ReviewPrompt.tsx`, `lib/day-review.ts`, open state in `lib/review-state.ts`):
  takes over the task card like Clarify. Before `settings.windDown` it's "morning" (overdue tasks, Today
  first); from then it's "night" (all open tasks, Tomorrow first). Opened by the banner or the Overdue
  chip; Later hides the banner until the next `<date>:<mode>`, in localStorage `dashboard_review_later`.
- **Deferrals, tomorrow's load, day closed** (2026-12-16):
  - **Moved 3×** (`lib/deferrals.ts` pure, `deferral-store.ts`): `applyTaskEdit` counts each move to a later day
    (`rescheduleTask` returns the old date; earlier takes one off) in Redis `dashboard:deferrals` or `.data/deferrals.json`
    (ids + counts, 60 days, 500 max), fail-soft. `Task.deferrals` via `attachDeferrals`. `isStuck` (≥3): row marker,
    Day review and `TaskMenu` lead with Break it down / Write the first step (`lib/task-steps.ts`, undo deletes them) /
    Someday (`somedayChange`) / Delete; bulk move skips them (`splitStuck`). Neutral, never red.
  - **Tomorrow's load**: night review only, `tomorrowLoad`/`loadLine` in `day-review.ts`; heavy is `lib/heavy-day.ts`
    (shared with `week.ts`, client-safe); heavy makes Next week primary.
  - **Day closed** (`lib/day-closed.ts` pure, `day-closed-state.ts`, `DayClosed.tsx`): finishing the night review
    stores `closedDayFor()` in localStorage `dashboard_day_closed`; `isDayClosed` holds until `settings.dayStart`.
    The task card shows Tomorrow at a glance + Reopen (undo); `ReviewPrompt` hides.
- **Keyboard-first** (2026-12-16, C16, `lib/shortcuts.ts` pure): one table (`SHORTCUTS`) drives the day review
  (`reviewKeyAction`), the open Messages card (`messageKeyAction`, `onKeyDown` on `.msgs__body`), the `?` overlay
  (`ShortcutsOverlay.tsx`, mounted in `Footline`) and ⌘K entries (`shortcutEntries`, kind "shortcut", `SHORTCUTS_EVENT`).
  Keys count only inside a `data-keyscope` panel with focus, never in fields or with ⌘/Ctrl/Alt (`plainKey`); a handled key
  calls `preventDefault`, and Join's J skips `[data-keyscope]`. Clarify keeps its own keys (an item's key wins over Skip
  via `defaultPrevented`). A new panel key goes in `SHORTCUTS` and its mapping function, with a test. No Q (Quick Add).
- **Put on calendar…** (2026-12-16, C22, WCAG 2.5.7): `TaskMenu` view "calendar" (key C) lists `calendarSlots`
  (`lib/calendar-slots.ts`: `freeSpans` from now, rounded to the quarter hour, until `slotWindowEnd` = wind down or
  midnight) for `taskMinutes`. A pick is the drop's `POST /api/events` with `taskId`, with Undo. `TaskDetailProvider`'s
  `planning` prop (null unless the calendar is live and privacy is off) gates it. User-initiated only, never suggested.
- **Weekly review** (2026-12-16, `WeeklyReview.tsx`, pure `lib/weekly-review.ts`, state `lib/weekly-review-state.ts`):
  takes over the task card like the day review. Steps: Done (`GET /api/review/week` → `getCompletedSince`, read-only,
  loaded on open, privacy-guarded), Slipped (`slippedTasks`: overdue, oldest first; Tomorrow / next Monday / Pick a
  day / Someday / Delete with confirm, undo on all but delete), Week ahead (`aheadDays` + `weekShapeLine` from
  `data.week`; suggests, never books), Inbox (Clarify count → `setClarifyOpen`). `WeeklyPrompt` shows on
  `settings.weeklyReview` ("fri" default: Fri ≥15:00 through Sunday; "sun": Sun ≥15:00; "off", `?weekly=`) until
  Later/finish (localStorage `dashboard_weekly_review`, slot = the week's Monday). ⌘K "Weekly review" (kind
  `action`, `event` on My day, else `/?review=week`). Deferral counts wait for `lib/deferrals.ts`.
- **Today's one thing** (2026-12-16, `lib/highlight.ts` pure, `highlight-store.ts`, `POST /api/highlight`, `Highlight.tsx`):
  the Day review's end asks for today's (morning) or tomorrow's (night) one thing (`highlightChoices`, `HighlightPick`).
  Stored per date for every device (Redis `dashboard:highlight:<date>`, 3 days, or `.data/highlights.json`): task id +
  name only, never written to Todoist; Undo on every change. `DashboardData.highlights` {today, tomorrow} (privacy keeps
  ids, not names). `HighlightPin` sits above the task list; the task menu has Make it / Clear today's one thing; the day
  note names it (`DayNoteOptions.highlight`, the AI note's `highlight`); MCP `get_today` returns `highlight` / `nextUp`.
  No pick → "Next up": `pickNextUp`/`nextUpReason` beside `rankTasks` in `lib/mcp/focus.ts` ("Overdue 2 days",
  "Deadline today · fits the 45-min gap"; gaps over `MAX_NAMED_GAP` aren't named), hidden after wind-down. It names a
  gap, never books one. `THIRD_PARTY_NOTE` lives in `mcp/note.ts` (re-exported by `views.ts`) so focus and views don't import each other.
- **Overdue group + tab title** (2026-12-16): `TaskList` splits late rows into a foldable "Overdue N" group above today's
  (`splitOverdue` in `lib/overdue-group.ts`, oldest first; open state in localStorage `dashboard_overdue_open`, open by default).
  Its header has "Reschedule all to today" (PATCH `date` per task, one `offerUndo` via `revertPatch`) and "One by one"
  (opens the morning Day review); both hidden in privacy mode or when tasks aren't live. `TabTitle.tsx` writes
  `tabGlance()` (`lib/tab-title.ts`: "Event in 12m · 2 due · 1 late") to `document.title` on the minute tick
  (`useNowSeconds(…, 60)`), re-applying it when Next rewrites `<title>`. ⚙ Privacy → Tab title (`settings.tabTitle`,
  `?tabtitle=counts|names|off`, default counts); privacy mode forces counts; a non-live source adds no part; the demo keeps
  its title; it stands aside while a Focus session exists (Focus owns the title).
- **Planning:** task rows are draggable onto `DayCalendar` while the calendar is live (`lib/task-drag.ts`
  holds the task, since drag data is hidden until drop). A drop is `POST /api/events` with `taskId`,
  which tags the event `[todoist:<id>]`; `blockedTasks()` reads that back for the row's "on calendar".
  It never writes to Todoist. HTML5 drag, so mouse only. Dragging a block (`isTaskBlock`, marked events
  only) past the calendar's edge pops it off as `.vcal__ghost` (portalled, so it carries `data-theme`);
  over `.column--tasks` a release deletes the event, not the task, with undo; elsewhere it goes back.
- **Event alerts** (`EventAlerts.tsx`, `lib/event-alerts.ts`): opt-in per browser in ⚙ (localStorage
  `dashboard_alerts`, sent keys in `dashboard_alerted`). Runs off the real clock in `today.timezone`, not
  `today.nowHour`, so `?now=` previews can't fire one. Tab must be open; hidden tabs refresh every 5 min.
- **One task menu:** date, priority, deadline and project are always set with Todoist's menu.
  `TaskMenu` is the pop-up on an existing task; `TaskFieldsMenu` (same file) is the same thing inside
  a form, writing nothing itself (`onChange`), used by `TaskDetail` and Ramble rows.
  **Making a task** (2026-12-11) uses `TaskComposer.tsx`, a copy of Todoist's quick add: name, description,
  chips (Date with calendar/time/repeat, Deadline "In N days" with "after date" shortcuts, Priority,
  Labels, Duration) and the project under a hairline; set chips wear Todoist's colors with an × (date math in
  `lib/task-composer.ts`). `NewTaskForm` ("+ Add task", the Messages task form) and Clarify (a suggested task is
  shown in it, editable in place, and its button adds it) both use it. Any new place that makes a task uses it too.
- **Quick Add** (2026-12-16, `QuickAdd.tsx`, pure `lib/quick-add.ts`): Q anywhere (not in a field, with a modifier,
  or while any `dialog[open]`/`[role=dialog]` is up) or ⌘K → "Add a task" (`action: "quick-add"`) opens one line in
  Todoist's quick-add syntax. `POST /api/tasks/quick` (`rejectCrossSite`, `features.todoist`, `QUICK_ADD_MAX` 500)
  sends it to Todoist's `/tasks/quick` (`quickAddTask`); Todoist is the parser. `previewQuickAdd` only previews chips
  (the date as the typed phrase, never a computed day); the toast reads Todoist's answer (`savedSummary`) and Undo
  deletes the just-made task. Mounted in `Footline` when Todoist is set up and privacy is off. No AI. The one
  place that makes a task without `TaskComposer`: a single line is the point.
- **Top row "simple" / "brief" (2026-10-30):** the same `TopUnified` card without the curve
  (`topuni--simple|brief`). Simple: now, high/low, one rain-or-wind line (`simpleOutlook`). Brief:
  up to four lines from `briefLines()` (`src/lib/weather-brief.ts`): rain window against a meeting,
  wind, UV, sunset/light left, tomorrow after 5pm. Fed by optional `Weather` fields (`high`, `low`,
  `feelsLike`, `rainWindow`, `windPeak`, `uvPeak`, `tomorrow`) from `restOfToday()` in `open-meteo.ts`.
- **Sky themes (2026-10-31):** ⚙ **Sky** (`settings.skyTheme`, `?skytheme=plain`, default "time"). `lib/day-part.ts`:
  `dayPart()` gives dawn/morning/noon/afternoon/golden/dusk/night from the real sunrise and sunset, `skyTime()` adds
  the sun's position; `WeatherScene` takes it as `time` (`data-part`, `--sun-x/y`). Palettes are `--sky-*` per part in
  the "SKY THEMES" block at the end of `globals.css` (light, clay, dark, in that order); weather only veils them
  (`--veil`, `--glow`). Colors the sky only, never cards or accents. `?part=golden` previews; `/sky?mode=dark|light|clay`
  is the dev-only contact sheet. ⚙ **Sky time** (`settings.skyPart`, `?skypart=`) and **Sky weather** (`settings.skyWeather`,
  `?skyweather=`) hold the sky at a pick (Night means the original sky and always shows the page dark; under Daylight the page follows the picked hour), "auto" by default; they change the sky only, never the clock, greeting or forecast
  text, so scenes get `isDay` and `time` from `sceneSky()`. `Ambient` wears the same skies and follows the page's theme
  and palette (`.ambient--sky`); its old sun-driven look remains under Plain. Glass's `SkyTint` is still separate.
  **Night has no theme:** `sceneSky()` drops `time` then, so the original night sky and Ambient stay untouched; don't add
  a night palette. Partly cloudy, overcast and fog draw as clear under sky themes (no cloud cover or mist over the sky, and not offered in ⚙ Sky weather; Plain keeps them). Clear mornings, noons and afternoons get `Puff` clouds, and birds; noon and afternoon only get dark's blue and light's pale blue
  (default; ⚙ **Light sky** `settings.lightSky`, `?lightsky=cream`, the one exception to no blue in light, with a clay counterpart).
  Art stays in the background: on Glass the top card draws its own sky at 45%; on Solid (2026-12-09) the top card's own scene
  (and the classic `.hello` / `.weather` scenes) is hidden, so it's as plain as every other card. How much page sky shows
  through cards is ⚙ Card opacity.
- **Card opacity** (⚙ Card opacity; one control, a separate value per surface, both in the last block of `globals.css`).
  Every card follows it, the top card too (2026-12-09: on Solid nothing is glassy). Solid surfaces: `settings.cardOpacity`,
  `?opacity=solid|subtle|sheer|frosted`, `data-cards` (100% default since 2026-12-16, 97%, 85% + blur, 60% + blur), over the page scene day and
  night, shown only with the Scene background and Motion on; it replaced the older 60%/93%/62% scene rules. Glass:
  `settings.glassOpacity`, `?glass=clear|frosted|milky|solid`, `data-glass`, overriding `--glass-fill` on `.morning` (frosted =
  Glass as designed, the default; solid = `--surface`); popovers keep `--glass-fill-strong`. Both go solid under
  `prefers-reduced-transparency` / `prefers-contrast: more`. Colors come from `--surface` / the glass tokens, so palettes need nothing extra.
- **Ambient** (`Ambient.tsx`): a full-screen clock over the sky (`WeatherScene` page variant with
  `fenced={false}` so meteors aren't cut out), opened by clicking the clock (`AmbientClock`, Enter/Space
  too; no button on the page); any key/click exits.
  **Glance line** (2026-12-16, pure `lib/ambient-glance.ts`, `glanceSource(data, choice)` → `AmbientClock glance`): next
  event as relative time + the `attentionChips()` total ("3 need you", minus "It's fine"/snoozed, as the strip counts).
  Each half only from live data, never the demo. ≤`NEAR_MINUTES` (10) to a start it steps up statically (bold, larger,
  accent bar; no motion or sound). Tapping the event opens `EventDetail` at the clock; the count focuses `section.attn`;
  elsewhere exits. ⚙ Privacy → Ambient glance (`settings.ambientGlance`, `?glance=names|times|off`). `?now=` freezes Ambient.
- **Since you last looked** (2026-12-16, pure `lib/since-last-look.ts`, `SinceLastLook.tsx` under `SourceNotice`):
  localStorage `dashboard_last_look` holds the last-visible time and FNV hashes of message keys, event keys with
  start/end, and open task ids — never content. Back after ≥30 min (≤3 days): one dismissible line, "Since 2:10pm:
  2 new messages, 1 event moved, 3 tasks done or moved." (or "nothing new"). Live slices only; events/tasks same day
  only; on tab return it waits for the refresh (8s max). Off in privacy mode and the demo.
- **Top row (2026-10-30):** `settings.topRow` — "simple" is the default since 2026-12-16; "unified" (`TopUnified`: one
  scenic card with greeting, clock, a one-line weather summary and the day's temperature
  curve as a full-width band, sun/moon included) or "classic" (`HelloCard` + `WeatherCard`),
  switchable under ⚙ **Top row**. The curve is `TempCurve` (sizes "full" and "wide",
  `refined` = smooth curve, past dimmer than ahead). `?now=14.5` previews another hour.
- **Calendar heading (2026-12-09):** just "Today" (the date is the top card's) with Now on the right; the Next/Now
  readout is its own line under it (`.vcal__upnext`): the event's color bar, a quiet label, the name, then
  `upNextWhen()` (`attention.ts`: "2:45pm · in 1h 44m" / "until 3:45pm · 40 min left"). `upNext()` returns the event;
  clicking the readout scrolls the calendar to it and pulses its block (`.vcal__event--flash`, 2s; it doesn't open it).
  × hides the line for that one event (`upNextKey`: day + id or name + start; `lib/upnext-state.ts`, localStorage
  `dashboard_hidden_upnext`, 2 days, with undo), so the next event brings it back.
- **Current page layout (2026-10-28):** header + weather, `AttentionStrip`, then
  `DayCalendar` (vertical, Google-Calendar-style day view: `HOUR_PX`, side-by-side
  overlap lanes from `layoutOverlaps()`, a now line (glides each 15s tick, snaps on a jump over 5 min: `nowJumped()` in `use-now.ts`), lands near now; owns the
  Now/Next readout and Focus timer controls) beside `TaskList` in `.twocol` (`SplitColumns`, 2026-12-10: a hidden handle in the gap, shown on
  hover/focus, drags or arrow-keys the calendar's share, 35–70%, default 56%; double-click/Enter resets; `settings.split`
  in the cookie, `?split=`, pure logic in `lib/split.ts`; no handle when the cards stack), then
  `WeekStrip`. **Archived (kept in the repo, not rendered):** `DashboardNav` (the left icon rail, 2026-12-15), `DayArc` (the
  horizontal arc and its `.dayarc*` CSS), `PlanCard` (so "Plan with AI" has no UI;
  `/api/plan/suggest` still exists), and `EmailList` (replies are reachable only via
  the attention strip's `ReplyQueue` popover). The server still fetches mail and the
  week-ahead data. To bring one back, render it in `Dashboard.tsx`.
- **Tablets** (2026-12-15, "TABLET" block at the end of `globals.css`): portrait 700–1100px (an iPad held
  upright) keeps calendar and tasks **side by side** — the owner's choice over stacking — both as tall as the
  screen allows (`--twocol-cap: clamp(520px, calc(100svh - 350px), 1100px)`), each scrolling inside, split
  handle kept; it undoes the ≤900px phone stack. The top card stays one row there and in touch landscape ≤900px tall. `pointer: coarse`
  ≥700px gets larger row type, a 64px hour gutter, 44px buttons/tabs/links, no sticky task hover and a softer dark ink. Phones
  (<700) and pointer desktops are untouched.
- **Changed from the reference:** the accent is teal in dark (`--accent`
  #4DC3C4) and **sage in light** (#4F725C, since 2026-10-29), instead of the
  source's green. Light mode has no blue at all: someday priority and meetings
  are plum, the neutral status a grey (DESIGN_LOG "Clean daylight").
  Don't reintroduce blue tokens in light. (One exception: the task card's
  Todoist P3 ring is Todoist's own blue — see List rows.)
- **Day note** (`src/lib/day-note.ts`): three voices via `settings.noteStyle`
  (timely default / gentle / plain); the task name is wrapped `**…**` and
  `HelloCard` bolds it via `splitNote` (the AI prompt asks for the same
  marker); no quotes around names. From `settings.windDown` (default 21,
  ⚙ "Wind down at") the note is a fixed wind-down line (no AI call) and
  `PlanCard` hides suggestions; before it, free time is capped at wind-down.
  The calendar's "That's the day" scene (`EndOfDay`) is all or nothing (2026-12-08): `endOfDayShown()` in
  `day-part.ts` shows it once it's evening (`eveningFrom()`: wind-down or nightfall, sunset + dusk, whichever is
  first) and no timed event (free ones too) is still ahead or under way; then it fills the whole calendar card
  (`.vcal--done`) and the hours go. Otherwise no scene at all, never part of the card. "Today's hours" (or a firm
  pull up) brings the hours back, opening on now; "Now" returns to the scene. `?now=` holds the calendar at that
  hour (`TodayInfo.preview`), so each state can be previewed. It shows **Tomorrow at a glance**
  (`tomorrowGlance()` in `lib/tomorrow-glance.ts`: first timed event, `weather.tomorrow`, top task),
  from the week strip's tomorrow and the 2-day forecast; no extra fetch. The page-wide
  `WeatherScene` (variant "page") adds meteors on clear nights and drifting
  sunbeams on clear days; `MeteorField` cuts every `.card`/`.attn` out of the
  meteor layer (clip-path, re-measured on scroll/resize) so meteors vanish
  behind sections.
- **List rows**: replies and Plan suggestions share one row style
  (`--row-hover` / `--row-lift`, no divider lines, neutral hover — never a
  colored text change). **Tasks mirror the Todoist app** instead (2026-10-29,
  "TODOIST-STYLE TASK ROWS" at the end of `globals.css`): a ring in Todoist's
  P1–P4 colors (`--todo-p1..4`, from `Task.todoistPriority` — the 3-level
  `priority` merges P2/P3 and stays for the editor/filters), "Project / Section"
  right-aligned with the project's color on the `#` (`section`, `projectColor`;
  `PROJECT_COLORS` in `todoist.ts` maps Todoist's color names), hairline dividers,
  and no "Today" on each row — only a time, a late date or a deadline. Sorted
  P1→P4 like the app.
- **Removed from the reference:** the day arc's task-due ticks + legend
  entry (tasks aren't calendar events; they stay in the task card), and the
  agenda card (replaced by `PlanCard`).
- All times are **decimal hours in the viewer's local day** (9.5 = 9:30am).
- Location + timezone are resolved per-request by `src/lib/location.ts`
  (query → device cookie → env → default) and threaded into weather, tasks,
  calendar and the clock. The browser shares position via `LocationSync` →
  `POST /api/location`. The reverse-geocoded name fills `weather.place`.
- Client components (the reference is static, so these add interaction):
  `WeatherCard` (temperature-curve scrub); `TaskList` (checkbox completes,
  click a task → `TaskDetail` editor popover — priority/due/project/labels/
  deadline/duration/notes, auto-saves per field; right-click → `TaskMenu`, a copy
  of Todoist's task menu at the pointer (`Popover align="point"`): date shortcuts
  via PATCH `date` → `rescheduleTask` (keeps time + repeat through a Sync
  `item_update`), P1–P4 via `todoistPriority`, Move to project/section,
  `POST /api/tasks/[id]/duplicate`, Todoist's keys; `+ Add task`); `DayArc`
  (click → `EventDetail` popover); `PlanCard` (replaced the agenda list —
  countdown ring, open gaps filled by `buildPlan()` in `src/lib/plan.ts`,
  Block → `POST /api/events` tagged `[todoist:<id>]` in the description,
  Unblock → `DELETE /api/events/[id]`; never writes to Todoist);
  `LocationSync`;
  `AutoRefresh` (60s `router.refresh()` while visible); `SettingsPanel`
  (writes the `dashboard_prefs` cookie, then `router.refresh()`).
- **Theme "timed"** ("Daylight" in ⚙, 2026-10-29 experiment): light from today's
  sunrise to sunset (`data.weather`), dark otherwise. `settings.theme` is a
  `ThemeChoice`; `Dashboard` resolves it once with `shownTheme()` and passes
  `ShownSettings` (theme is plain light/dark/system) down — anything that sets
  `data-theme` must use the resolved theme, never the raw choice. Only
  `SettingsPanel` sees the raw choice.
- Settings precedence (`src/lib/settings.ts` → read in `page.tsx`): URL query
  → `dashboard_prefs` cookie → `DEFAULT_SETTINGS`. `dayStart`/`dayEnd`/
  `weatherStart` are the exception: `page.tsx` layers `config.arcFrom`/
  `arcTo` in as the *stored* fallback ahead of the cookie, so the real
  precedence for those three is query → cookie → env config →
  `DEFAULT_SETTINGS`'s own hardcoded 6/22/6.
- `dashboard-data.ts`'s `getDashboardData` takes a `DayWindow` (`dayStart`,
  `dayEnd`, `weatherStart`) built from resolved settings — `arc` and
  `weatherArc` on `DashboardData` are derived from it, `weatherArc` sharing
  `dayEnd` but with its own start. `WeatherCard`'s `arc` prop is always
  `data.weatherArc`, never the day arc. `formatHour` (`format.ts`) takes
  `h % 24` before computing am/pm — needed once `dayEnd` can legitimately
  be `24` (midnight), which used to collide with noon's "12:00pm" label.
- **Nothing fails quietly** (2026-11-28): every failed read in `dashboard-data.ts` goes through `settle`/`soft`,
  which turn it into a `SourceIssue` (`lib/source-issues.ts`: `classifyError`, `groupIssues`, `logLine`) on
  `DashboardData.issues` and `console.error` it (production too, no bodies or tokens). `SourceNotice` lists them
  with cause and fix; task and calendar cards show `card__error` instead of sample rows. Never add a bare
  `.catch(() => fallback)` to a page read; use `soft()`. Todoist task reads are `cache: "no-store"`.
- **Defaults = the owner's setup** (2026-12-16): theme "system" (follows the device; Daylight is opt-in), card opacity "solid", top row "simple",
  density "comfortable"; the rest of `DEFAULT_SETTINGS` already matched. `/health` is a 404 and out of the ⌘K menu
  unless `features.health` (Hevy, FatSecret, or the owner's `NEXT_PUBLIC_HEALTH_REST_DAYS`/`NUTRITION_GOALS` set), so the public demo and fresh copies have no Health page.
- **Sign-in and the protection check** (2026-12-16, C55/C56): on a hosted address (`isHosted`: Vercel or a non-local
  Host) `/api/auth/google` and Connections run `checkProtection` (`lib/protection-check.ts`, pure rules in
  `lib/protection.ts`): cookie-less GETs of `/api/protection/ping` on `VERCEL_PROJECT_PRODUCTION_URL` and this host.
  Only "protected" (401/403/redirect elsewhere), the built-in login, a proxy header or `DASHBOARD_ALLOW_PUBLIC=true`
  unlock Connect Google; "couldn't verify" never does. Optional login (`lib/login.ts`, gate in `src/proxy.ts`):
  `DASHBOARD_PASSWORD_HASH` (`npm run -s login:hash`) or `DASHBOARD_PASSWORD` + `DASHBOARD_SESSION_SECRET`, cookie
  `dash_session` (HMAC, 30 days, fingerprint of password+secret), `/login`, `POST /api/login` (rate-limited) and
  `/api/login/logout`; MCP paths (`mcpOnlyPath`) stay open. `DASHBOARD_TRUST_PROXY_HEADER` passes a proxy's header.
  A wrong setting is `broken` → 503 everywhere. Any new open path goes in `openPath`, with a reason.
- **Google sign-in help** (2026-12-16, `lib/google/sign-in-help.ts`, pure): tokens keep `connectedAt` (refresh carries it,
  old records lack it → no warning). `signInAge` warns from day 6 to 7 → `DashboardData.googleEnding`, a quiet
  `SourceNotice` line; past day 7 still working means not Testing; `GOOGLE_OAUTH_PUBLISHED=true` silences it. OAuth
  errors map to one exact fix + SETUP.md anchor (`SETUP_ANCHORS`; renaming a SETUP heading means updating them); the
  callback puts only a code in `?google=error:<code>`, never Google's text. A 403 `SERVICE_DISABLED` throws
  `GoogleApiDisabledError` from `googleFetch`. Connections rows: "Needs attention", "last worked" (`mergeRecord`),
  and **Test** → `POST /api/connections/test` (`rejectCrossSite`, known id, configured, not demo, 20/min;
  `lib/connection-test.ts`: one read-only call per source, `classifyError(..., { quiet: true })`, recorded like a read).
  A new source gets a `CHECKS` entry there.
- **Docs for newcomers** (2026-12-16): `README.md` is the short public pitch, `docs/SETUP.md` the walkthrough,
  `docs/REFERENCE.md` the full technical reference (the old README), `docs/PRIVACY.md` what a copy reads/stores/sends.
  Settings → Connections shows a "Get started" checklist (`lib/first-run.ts`) linking to SETUP.md anchors; renaming
  a SETUP.md heading means updating those anchors. A new integration's variables go in REFERENCE.md and `.env.example`.
- **Get started + calendar link** (2026-12-16): `firstRunSteps` (`lib/first-run.ts`) runs fastest first with a `time`
  and `optional` per step (Redis hosted-only, Weather 1 min, Todoist 2 min, "Add your calendar" 2 min = a working
  `ical` row **or** Google connected, Google ~15 min optional); `firstRunProgress`/`showFirstRun` count required steps
  only. SETUP.md mirrors the order (4 Weather, 5 Todoist, 6 Calendar link, 7 Google; anchors in `first-run.ts`).
  `ICAL_URLS` (server-only, `config.ical`, `features.ical`; counts against demo mode and turns weather on) is read by
  `lib/ical/feed.ts` (10s timeout, 5 MB cap via `readCapped`, 5-min RAM cache, errors scrubbed of the address) and
  parsed by pure `lib/ical/parse.ts` into `GCalEvent`s (RRULE expanded over today…+6 only). They join as extra
  calendars with no `id` through `mergeAgendas`; with only links, `agenda` is live from them and
  `DashboardData.calendarWritable` is false (no drops/edits) and `googleCalendar` false (no Google logo by "Today"). Connection key `ical` ("Calendar link", group `links`),
  `IssueService` "ical", labelled "Calendar link N" — never log or show an address.
- **Docker and the Deploy button** (2026-12-16): `Dockerfile` (multi-stage, standalone server, user `node`, volume
  `/app/.data`) sets `DASHBOARD_STANDALONE=true`, the only switch for `output: "standalone"` in `next.config.ts`, so Vercel
  builds are unchanged. `docker-compose.yml`: `.env.local` at runtime, port on 127.0.0.1, optional `redis` profile
  (Redis + serverless-redis-http, since the app speaks Upstash REST). The GHCR release workflow (amd64+arm64 on `v*.*.*`
  tags only) is pending, its YAML in SETUP.md (BACKLOG B-19); cutting a release is in SETUP.md "Run with Docker". Never bake secrets or
  `.env*` into the image (`.dockerignore`). README's Deploy button prompts only `DASHBOARD_TIMEZONE` (never keys: the
  deployment isn't locked yet) and provisions Upstash via `stores` (`upstash` / `upstash-kv`). A file read at runtime
  outside `.data` must be traced into standalone; check `docker build` when adding one. Route files export only
  handlers and route config (shared cookie names are in `lib/oauth-cookies.ts`); `npm ci` must pass on Linux.
- **Setup stages** (2026-12-16, `lib/setup-stage.ts`): a slice that's `off` (not set up) is empty, never sample
  rows; My day hides its card (the other goes full width) and `SetupHint` names it ("A calendar" for Google or a link) with a link to Connections.
  Only the demo (`DashboardData.demo`, "local" | "hosted") shows sample data, under `DemoBanner`. No
  `DASHBOARD_USER_NAME` → the greeting has no name.
- **Last good data** (2026-12-16, `lib/last-good.ts`): `dashboard-data.ts` keeps the newest live read of today's
  tasks and calendar in RAM (one per slice, scoped to day + timezone, 3h max; never Redis or disk). A failed read
  that has one returns it with `DashboardData.asOf` while the slice stays `mock`, so live-only features stay off;
  cards show it dimmed under `StaleTag`'s "As of 9:12am", task rows `inert`. The demo returns before it.
- **Refresh hold** (2026-12-16, `lib/refresh-hold.ts`): `AutoRefresh` waits while there's an explicit hold
  (`useRefreshHold`: `Popover`, `ConfirmDialog`, `MessageFull`), the pointer is down, an HTML drag, focus in a text
  field, `dialog[open]`/`[data-refresh-hold]`, or input in the last 2s; it runs once clear (5 idle minutes release
  any hold). Anything new that opens over the page or reorders rows under the cursor takes a hold.
- `dashboard-data.ts` marks each slice `live` / `mock` (configured but the
  fetch failed — `SourceNotice` under the top row and `StaleTag` show, and
  `Dashboard` keeps those rows out of `AttentionStrip`) / `off` (nothing
  configured — silent).
- `Popover` (`src/components/Popover.tsx`) is the shared portalled-card shell
  (anchored positioning + viewport clamp + outside-click/Esc close); it carries
  its own `data-theme` since it renders outside `.morning`. Both
  `EventDetail` and `TaskDetail` build on it; their `*Provider`s wrap the tree
  in `Dashboard`.
- Task writes go through `/api/tasks*`, which `revalidateTag("todoist")` on
  success. `/api/tasks/meta` lazily supplies the project + label lists.
- Cards render only from `src/lib/types.ts`. New data sources map into those
  shapes in `src/lib/dashboard-data.ts`; never hardcode into components.
- `src/lib/format.ts` (+ the curve math in `WeatherCard`) port the design's
  `renderVals()` — keep parity when the design changes.
- Nothing configured → demo mode (frozen `mock-data.ts`, exact reference).
  Every `/api/tasks*` write route checks `features.todoist`/`features.google`
  before calling out, so a deployment with no secrets fails closed (400) —
  this is what makes the public demo deployment safe. See docs/REFERENCE.md → Deploying.
- Google token storage (`src/lib/google/tokens.ts`) auto-picks its backend:
  Redis when `UPSTASH_REDIS_REST_URL`/`_TOKEN` **or** `KV_REST_API_URL`/
  `KV_REST_API_TOKEN` are set (required on serverless hosts — the local file
  store doesn't survive between invocations there; the latter pair is what
  `vercel integration add upstash/upstash-kv` actually injects, kept for
  compatibility with the old first-party Vercel KV naming), else the
  gitignored `.data/google-tokens.json` file.
- `getAgenda` (`src/lib/google/calendar.ts`) auto-discovers every calendar
  the account can see via `calendarList` (`discoverCalendars`, min access
  role `freeBusyReader`) — including one shared from another Google
  account, no extra OAuth scope needed — minus
  `config.google.calendarExcludeIds` (`GOOGLE_CALENDAR_EXCLUDE_IDS`,
  comma-separated). Events are fetched with `Promise.allSettled`, so one
  calendar failing doesn't blank the rest; ids are prefixed with their
  calendar's index since Google's event ids are only unique within a
  calendar.
- Every Gmail/Calendar call goes through `googleFetch` (`tokens.ts`), which
  attaches the token and, on a 401, refreshes once, persists and retries —
  never call Google with a hand-built `Authorization` header. The stored
  `expiresAt` isn't proof a token works: Google invalidated one early on
  2026-09-30 and the dashboard sat on sample mail until this existed.
  It also queues every Gmail read behind one limiter (8 at a time) and retries rate limits
  (`lib/google/rate-limit.ts`): Gmail says "slow down" with a 403, which once showed as
  "rejected the credentials" + Reconnect (2026-12-11, after Messages began reading the whole
  inbox). A limit that outlasts the retries comes back as a 429, so it reads as rate-limited.
- A dead Google connection (not connected / no refresh token / `invalid_grant`)
  throws `GoogleAuthError` (`oauth.ts`); `settle` in `dashboard-data.ts`
  surfaces it as `DashboardData.googleReconnect`, and `StaleTag`'s `reconnect`
  prop turns the "Sample" pill into a "Reconnect Google" link.
- `src/proxy.ts` refuses any `Host` that isn't local (`lib/allowed-hosts.ts`, DNS rebinding, reads too),
  unless on Vercel or listed in `ALLOWED_HOSTS`, so reaching `next dev` by LAN address needs that env.
- Email text helpers are pure in `lib/google/mail-text.ts`. Gmail links name the connected account
  (`getAccountEmail`, `account` from `/api/replies/meta`), never `/u/0`, once labels have loaded.
- **Every write route calls `rejectCrossSite(request)`** (`src/lib/request-guard.ts`)
  first — 403 for requests from another site (`localhost` has no login in front
  of it). Path ids are validated before they reach a URL (`validTaskId`,
  `validMessageId`; calendar event ids are `encodeURIComponent`-ed in
  `eventUrl`). Add both to any new write route. `guardAi` builds on the same check.
- External fetches carry `AbortSignal.timeout` (Google/Todoist 15s, Open-Meteo
  10s, geocode 4s) so a hung API can't hold the page render.
- Popover editors save fields on blur; `Popover` blurs the focused field before
  closing (outside click / Esc), and × buttons call `flushFocus()` first — keep
  that for any new editor, or an in-progress edit is dropped on close.
  Destructive actions (delete, complete) close the card only after the server
  says ok. `EventDetail` debounces reschedules (one PATCH once fields settle);
  events clipped to 00:00/24:00 (they span past today) can't be dragged or
  re-timed here.
- **Undo** (`lib/undo.ts`, `UndoToast`, reverse logic in `lib/task-undo.ts`): one pending offer, shown
  eight seconds; writes happen at once and undo is a real reverse write. Any new one-click write calls
  `offerUndo(text, fn)`, unless it can't be reversed (deleting a Todoist task), which keeps a confirm.
  Reverse routes: `POST /api/tasks/[id]/reopen`, `POST /api/replies/[id]/restore`,
  `POST /api/clarify/thread/[id]` (`untrash`, `restore`), PATCH `/api/events/[id]` `{ restore: true }`.
- **Tests:** `npm test` (vitest, `src/**/*.test.ts`). Pure logic in `src/lib` gets a test with any change.
- **`BACKLOG.md`** holds open product work and why it's ranked as it is; decided work moves to
  `DESIGN_LOG.md`. Add to it when something is deferred.
- `getAgenda` and `getWeekAgendas` leave out declined events and timed working-location markers.
  `AgendaEvent.free` (Google "free") stays drawn but is out of conflicts, free gaps and booked hours.
- `Popover`'s `hold` keeps it open on outside click and Esc while a form has unsaved content.
- **Never send email.** Drafts only. `googleFetch` calls `assertNoSend`
  (`src/lib/google/no-send.ts`, which also blocks the `/upload/...send` form and
  any `/batch` request) and `scripts/check-no-send.mjs` runs before
  every build/lint; both refuse Gmail send endpoints. `gmail.modify` allows
  sending, so these are the real guarantee. Don't add a send path or weaken
  them (DESIGN_LOG → "Hard guardrail").
- Gmail scope is `gmail.modify`, not `gmail.readonly` — `EmailList`'s
  Trash/Move actions need it. `trashMessage`/`moveMessageToLabel`/
  `listGmailLabels` (`src/lib/google/gmail.ts`) back `/api/replies/[id]/
  trash`, `/api/replies/[id]/move`, `/api/replies/meta`. Both write routes
  `revalidateTag(GMAIL_TAG)` so the next render reflects the change — same
  convention as the Todoist write routes. Widening the scope means any
  already-connected token needs a fresh `/api/auth/google` consent; it
  won't pick up write access on its own.
- `EmailList` fetches `/api/replies/meta` (labels + Gmail's own colors) on
  mount into a module-level cache, not on first "Move…" click — the
  popover should never show its own loading state. Trash/Move filter the
  cleared reply out of the *client-rendered* list immediately; they don't
  wait for the `router.refresh()` they still trigger in the background to
  reconcile the count/server state.
- Calendar scope is `calendar.readonly` **+** `calendar.events` (event
  read/write; deliberately not the broader `calendar` scope, which also
  covers creating/deleting/sharing whole calendars). `AgendaEvent.id` is
  `<encodeURIComponent(calendarId)>:<eventId>` (`compositeId`/
  `parseCompositeId` in `calendar.ts`) — it used to be a positional
  `calendarIndex`, which broke the moment `discoverCalendars()` returned
  calendars in a different order between requests; the real calendar id is
  the only thing safe to persist across a render. `deleteEvent`/
  `updateEvent` operate on a single occurrence (the list call already used
  `singleEvents=true`), so a recurring event's other instances are
  untouched — no "this vs. all" chooser needed. `EventDetail` opens as a
  Google-style read view (`EventRead.tsx`, `gevent__*`), filled by
  `GET /api/events/[id]` (`getEventDetails`: repeat text from `lib/recurrence.ts`,
  guests + answers, reminders, calendar, `canWrite` for "Going?", `canEdit` for edit/delete: organizer, the calendar's own event, or `guestsCanModify`) when it opens. "Going?" is PATCH
  `rsvp` → `setRsvp` (this occurrence, `sendUpdates=none`). The pencil opens the
  edit form (`eventedit__*` in globals.css, mirroring `taskedit__*`), which covers name,
  date/start/end, location, description, and delete; guests, reminders and
  recurrence are deliberately not editable here — `event.htmlLink` ("Open
  in Calendar") is the escape hatch for those.
- **Meeting prep** (2026-12-16, C17, no AI): `EventPrep.tsx` in `EventRead` under the guests, when there are
  guests besides you. `POST /api/events/prep` (`rejectCrossSite`, `rejectInPrivacy`, `parsePrepRequest`) →
  `getThreadsWith` (`gmail.ts`: one thread search + Subject headers, GETs via `googleFetch`, 3 threads) and
  `searchTaskNames` (`todoist.ts`, one filter, whole-word matches via `matchPrepTasks`). Pure helpers in
  `lib/meeting-prep.ts` (≤10 guests, 90 days). Each part null on failure; the Gmail search link always shows.
  Cached per session in the browser; subjects and dates only, never bodies.
