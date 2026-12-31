@AGENTS.md

# Morning Dashboard — agent notes

Current rules and invariants only. History and the reasons behind choices are in
[`DESIGN_LOG.md`](DESIGN_LOG.md) (newest first); open work is in [`BACKLOG.md`](BACKLOG.md).
Public docs: [`README.md`](README.md) (pitch), [`docs/SETUP.md`](docs/SETUP.md) (walkthrough),
[`docs/REFERENCE.md`](docs/REFERENCE.md) (env vars, endpoints, settings, MCP), [`docs/PRIVACY.md`](docs/PRIVACY.md)
(kept in step with `src/app/privacy/page.tsx`), [`CONTRIBUTING.md`](CONTRIBUTING.md), [`CHANGELOG.md`](CHANGELOG.md)
(Keep a Changelog; user-visible changes go under Unreleased), [`SECURITY.md`](SECURITY.md).

## Working rules

- **Design decisions get logged.** A design/product choice (new UI pattern, behavior tradeoff, naming/copy call,
  security or architecture decision with user-facing consequences) gets a `DESIGN_LOG.md` entry at the top (problem,
  decision, reasoning, alternatives, tradeoffs). Routine bug fixes with no real alternative don't. Deferred work goes in
  `BACKLOG.md`; decided work moves to `DESIGN_LOG.md`.
- **Tests:** `npm test` (vitest, `src/**/*.test.ts`). Pure logic in `src/lib` gets a test with any change. CI
  (`.github/workflows/ci.yml`, every PR and push to main) runs the never-send check, ESLint, `next typegen` +
  `tsc --noEmit` and `npm test`, with no secrets: tests never call the network.
- **Docs move with the code.** A new env var goes in `docs/REFERENCE.md` (or SETUP.md) and `.env.example`; a new route
  gets a row in REFERENCE's endpoints table; a new MCP tool goes in REFERENCE's Claude section; a new setting goes in
  `lib/settings-registry.ts` and `npm run docs:settings` regenerates REFERENCE's table (`settings-table.test.ts` fails
  while it's stale); anything new the app stores or sends goes in `docs/PRIVACY.md` and `src/app/privacy/page.tsx`.
- **No owner data in the repo.** Never put the owner's own numbers, schedule, names, places, accounts or groups in code,
  docs or tests. Personal values come from env (`DASHBOARD_USER_NAME`, `GOOGLE_CALENDAR_COLORS`,
  `NEXT_PUBLIC_HEALTH_REST_DAYS`, `NEXT_PUBLIC_NUTRITION_GOALS`, …) or gitignored `.data/`/Redis.
- **Secrets** live only in gitignored `.env.local` and the private deployment's env, never `NEXT_PUBLIC_`, never logged,
  never returned to the browser.
- All times are **decimal hours in the viewer's local day** (9.5 = 9:30am).

## Hard guardrails

- **Never send email.** Drafts only. `googleFetch` calls `assertNoSend` (`lib/google/no-send.ts`: blocks Gmail send,
  the `/upload/...send` form and any `/batch` request) and `scripts/check-no-send.mjs` runs before every build/lint and
  refuses send endpoints and Composio send/post/draft/delete tool names. `gmail.modify` allows sending, so these are the
  real guarantee. Don't add a send path or weaken them (DESIGN_LOG → "Hard guardrail").
- **Email is archived, never deleted.** `isGmailDelete` (`no-send.ts`) refuses trash, untrash, batchDelete and DELETE on
  messages and threads; `check-no-send.mjs` refuses code naming them (tests excepted). The triage action is `archive`
  (`triageAction` maps an old "trash"); Clarify's email let-go is `archiveTodoThread`; the reply queue uses `archiveReply`.
- **Every write route calls `rejectCrossSite(request)`** (`lib/request-guard.ts`) first: 403 from another site. Path ids
  are validated before they reach a URL (`validTaskId`, `validMessageId`; calendar ids are `encodeURIComponent`-ed in
  `eventUrl`). `guardAi` builds on the same check. Every detail route that returns people's text calls `rejectInPrivacy`.
- Every `/api/tasks*` and Google write route checks `features.todoist`/`features.google` before calling out, so a
  deployment with no secrets fails closed (400): that is what makes the public demo safe.
- External fetches carry `AbortSignal.timeout` (Google/Todoist 15s, Open-Meteo 10s, geocode 4s, iCal 10s).
- `src/proxy.ts` refuses any `Host` that isn't local (`lib/allowed-hosts.ts`, DNS rebinding, reads too), unless on Vercel
  or listed in `ALLOWED_HOSTS`. It also runs the optional login gate (below).
- Never book or move calendar time on the user's behalf: features name gaps and suggest; a block is only ever written
  by an explicit click or drop.

## Data flow

- Cards render only from `src/lib/types.ts`. New sources map into those shapes in `lib/dashboard-data.ts`; never
  hardcode into components. `lib/format.ts` (+ the curve math in `WeatherCard`) ports the design's `renderVals()`.
- Each slice is `live` / `mock` (configured, the read failed) / `off` (not configured). **Setup stages**
  (`lib/setup-stage.ts`): an `off` slice is empty, never sample rows; My day hides its card (the other goes full width)
  and `SetupHint` names it ("A calendar" for Google or a link) with a link to Connections. Only the demo
  (`DashboardData.demo`, "local" | "hosted": nothing configured, or `DASHBOARD_FORCE_MOCK`) shows the frozen
  `mock-data.ts`, under `DemoBanner`. No `DASHBOARD_USER_NAME` → the greeting has no name.
- **Nothing fails quietly.** Every failed read in `dashboard-data.ts` goes through `settle`/`soft`, which turn it into a
  `SourceIssue` (`lib/source-issues.ts`: `classifyError`, `groupIssues`, `logLine`) on `DashboardData.issues` and
  `console.error` it (no bodies or tokens). `SourceNotice` lists them with cause and fix; task and calendar cards show
  `card__error`. Never add a bare `.catch(() => fallback)` to a page read; use `soft()`. A dead Google connection throws
  `GoogleAuthError` (`oauth.ts`) → `DashboardData.googleReconnect` → `StaleTag`'s Reconnect link.
- **Last good data** (`lib/last-good.ts`): the newest live read of today's tasks and calendar stays in RAM (per slice,
  day + timezone, 3h max; never Redis or disk). A failed read that has one returns it with `DashboardData.asOf` while
  the slice stays `mock`, so live-only features stay off; cards are dimmed under `StaleTag`'s "As of 9:12am", task rows
  `inert`. The demo returns before it.
- `getDashboardData` takes a `DayWindow` (`dayStart`, `dayEnd`, `weatherStart`); `arc` and `weatherArc` derive from it
  (`weatherArc` shares `dayEnd`, own start). `WeatherCard`'s `arc` is always `data.weatherArc`. `formatHour` takes
  `h % 24` because `dayEnd` can be 24.
- Location + timezone are resolved per request by `lib/location.ts` (query → device cookie → env → default) and threaded
  into weather, tasks, calendar and the clock. `LocationSync` → `POST /api/location`; the reverse-geocoded name fills
  `weather.place`.
- Todoist task reads are `cache: "no-store"`. Task writes go through `/api/tasks*`, which `revalidateTag("todoist")`;
  Gmail write routes `revalidateTag(GMAIL_TAG)`. `/api/tasks/meta` lazily supplies projects + labels.
- `AutoRefresh` runs `router.refresh()` every 60s while visible. **Refresh hold** (`lib/refresh-hold.ts`): it waits while
  there's an explicit hold (`useRefreshHold`: `Popover`, `ConfirmDialog`, `MessageFull`), the pointer is down, an HTML
  drag, focus in a text field, `dialog[open]`/`[data-refresh-hold]`, or input in the last 2s; it runs once clear (5 idle
  minutes release any hold). Anything new that opens over the page or reorders rows under the cursor takes a hold.

## Settings

- Every setting is defined once in `lib/settings-registry.ts` (section, label, description, options, URL params,
  `pages`, `quick`, `when`/`hiddenNote`); its test checks each option against `parseSettings`. Precedence
  (`lib/settings.ts`, read in `page.tsx`): URL query → saved settings → `DEFAULT_SETTINGS`; for
  `dayStart`/`dayEnd`/`weatherStart`, env (`DASHBOARD_ARC_FROM`/`_TO`) sits between the saved ones and the defaults.
- **Settings sync across devices** (2026-12-17, `lib/prefs-sync.ts`): saved settings = the `dashboard_prefs` cookie plus
  `dashboard_prefs_at` (per-setting change times, stamped by `prefs-cookie.ts`), merged per setting with the shared
  copy (`prefs-store.ts`: Redis `dashboard:prefs` or `.data/prefs.json`) by `storedPrefs()` (`lib/stored-prefs.ts`),
  newer wins; a newer cookie value is pushed in `after()`; `PrefsCookieSync` writes the result back into the cookie.
  Every page that reads settings goes through `storedPrefs()`, never the raw cookie. `DEVICE_ONLY` (privacy, split)
  stay per device. Only private deployments share (`features.google|composio|todoist`).
- **Cross-device state** (2026-12-17, `lib/shared-state.ts`, store `shared-state-store.ts`: one Redis hash
  `dashboard:shared` or `.data/shared-state.json`; route `/api/shared`; browser `lib/shared-client.ts`): namespaces
  `snoozed` (Mark read / Make task / Wait a day / Waiting Done), `banners`, `upnext` (both hashed keys via
  `hidden-keys.ts`, since a key can be an event name), `review`, `weekly`, `dayclosed` (`shared-slot.ts`), `clarify`.
  Ids, times and slot strings only; newest server-stamped write wins. Each render carries `DashboardData.shared`,
  seeded by `SharedSeed`; a click shows at once and posts; pending writes overlay snapshots until acknowledged. Old
  localStorage keys are moved over once and removed. Anything new that hides a row "for you" goes here, not localStorage.
  Stays per device: event alerts (browser permission), `dashboard_alerted`, focus timer, Health journal (BACKLOG B-22),
  since-last-look, open/expanded UI state, location, import undo.
- **Defaults are the owner's setup:** theme "system", surface "solid", card opacity "solid", top row "simple", density
  "comfortable", style "clean", calendar look "dashboard", weekly review "fri".
- `settings.theme` is a `ThemeChoice` ("timed" = Daylight: light sunrise→sunset). `Dashboard` resolves it once with
  `shownTheme()` and passes `ShownSettings`; anything that sets `data-theme` uses the resolved theme. Only settings UI
  sees the raw choice.
- **Settings page** (`/settings`, `/settings/<section>`, `components/settings/`): section list beside the open section
  (on phones the list, then a section screen). Same shell as My day/Health (`.morning`, scene, `.card`s, `rq__btn`,
  footer); its CSS only lays them out, never styles of its own. Rows say "Set by this page's link" when a query param
  pins them (`pinnedByUrl`). Per-section "Reset to defaults" drops the section's fields from the cookie
  (`resetSection`, `replacePrefs`), never writes defaults, offers Undo. Event alerts stay in localStorage
  (`EventAlertsField bare`).
- **Footer ⚙** (`SettingsPanel.tsx`, "Pages and settings", `page` prop) is a quick menu: the other pages first
  (`placeLinks(here, query, from)`: My day / Health / Settings minus the current one, 44px rows, `CARRIED_PARAMS`
  kept, `?from=health` to Settings), then `quickSettings(page)`, then "All settings…" and "Search settings…". Focus moves
  in on open and back to the ⚙ on Esc. Links carry presentation params (`carriedQuery`).
- **⌘K** (`CommandMenu.tsx`, pure `lib/command-menu.ts`, mounted in `Footline`): pages, sections, settings, choice
  values, actions and shortcuts. A setting navigates to `/settings/<section>#set-<key>` and `flashRow` highlights it; a
  value sets the cookie with Undo. `openCommandMenu()` opens it.
- **Export / import** (About & advanced → `BackupRow.tsx`, pure `lib/backup.ts`): one JSON of `dashboard_prefs` plus the
  `LOCAL_PARTS` localStorage keys. Import checks each part with its own parser, previews changes in words (never stored
  keys), merges (never removes), reloads, and offers Undo from sessionStorage `dashboard_import_undo`. A new
  `dashboard_*` key the page reads gets a `LOCAL_PARTS` entry with a check.
- **ConfirmDialog** (`components/ConfirmDialog.tsx`, `.cdialog`): the one confirm for actions that can't be undone
  (Disconnect Google, Disconnect Claude chat, remove a saved key). Native modal `<dialog>`, focus on Cancel,
  Escape/backdrop cancels, stays open while busy, errors inside. Reversible writes use Undo instead.

## Connections and keys

- **Connections** (Settings → Connections, `ConnectionsSection.tsx`, pure rows `lib/connection-rows.ts`, loaders
  `lib/settings-connections.ts`): one row per source (`SOURCES`, incl. Hevy, FatSecret, Notion, Calendar link) with
  state (working/ready/signin/problem/off/missing/demo), last read, what it powers, setup. Env-only sources list variable
  names with a copy button (never values). Google has Connect / Reconnect / Disconnect (`/api/auth/google?return=settings`
  → callback returns via the `gdash_oauth_return` cookie, `lib/oauth-cookies.ts`; Disconnect POSTs
  `/api/auth/google/logout` after a confirm). It never reads the services itself: renders record what they saw in memory
  (`lib/connection-record.ts`: `recordLoad`, `recordHealthReads`; `mergeRecord` keeps "last worked"). **Test** →
  `POST /api/connections/test` (`rejectCrossSite`, known id, configured, not demo, 20/min; `lib/connection-test.ts`: one
  read-only call per source, `classifyError(..., { quiet: true })`, recorded like a read).
- Switches write `settings.off` (cookie only); `dashboard-data.ts` reads through its `use` map, so an off source is never
  fetched. A new source gets a `SOURCES` row and a `CHECKS` entry; one read on My day also gets a `CONNECTION_KEYS` entry
  and goes through `use`, never `features`.
- The footer's `ConnectionsLink` (My day only, since only it loads every source) keeps the ok/warn/bad dot
  (`DashboardData.connections`) and opens the section.
- **Get started** (`lib/first-run.ts`): `firstRunSteps` fastest first, with `time` and `optional` per step (Redis
  hosted-only, Weather, Todoist, "Add your calendar" = a working `ical` row or Google, Google optional);
  `firstRunProgress`/`showFirstRun` count required steps only. Steps link to `docs/SETUP.md` anchors, as do
  `SETUP_ANCHORS` in `lib/google/sign-in-help.ts`: renaming a SETUP heading means updating both.
- **About & advanced** (`AdvancedSection.tsx`): version (`APP_VERSION` from package.json via `lib/app-version.ts`,
  server imports only) and commit (`versionInfo`), storage, MCP and its last call
  (`lib/mcp/last-call.ts`), the MCP call log, Claude chat's Disconnect, login Sign out, export/import.
- **Keys in Settings** (`lib/keys/`): Todoist, Hevy, Notion, the AI model and Composio keys can be entered in Connections
  (`KeyForm.tsx`, `POST /api/settings/keys`). Only `KEY_VARS` (`fields.ts`); the environment always wins
  (`inEnvironment`). Write-only: the page gets "saved · when", never a value. Each save is checked with one read-only
  call first (`check.ts`; Composio isn't). AES-256-GCM (`seal.ts`) under `DASHBOARD_SECRETS_KEY`, in Redis
  `dashboard:keys` or `.data/keys.json`. Off without that key; on Vercel also needs `DASHBOARD_KEYS_IN_UI=true` and
  Redis (`keysAvailability`). `instrumentation.ts` loads them at startup onto `globalThis` (`overlay.ts`); `syncKeys()`
  picks up another instance's save within a minute. `config`'s key fields and `features` are getters and
  `isDemoMode()` is a function so a save applies at once; never cache them in a module const.

## Hosting, sign-in and storage

- **Protection check** (`lib/protection-check.ts`, pure rules `lib/protection.ts`): on a hosted address (`isHosted`:
  Vercel or a non-local Host) `/api/auth/google` and Connections fetch `/api/protection/ping` cookie-less on
  `VERCEL_PROJECT_PRODUCTION_URL` and this host. Only "protected" (401/403/redirect elsewhere), the built-in login, a
  proxy header or `DASHBOARD_ALLOW_PUBLIC=true` unlock Connect Google; "couldn't verify" never does.
- **Optional login** (`lib/login.ts`, gate in `src/proxy.ts`): `DASHBOARD_PASSWORD_HASH` (`npm run -s login:hash`) or
  `DASHBOARD_PASSWORD`, plus `DASHBOARD_SESSION_SECRET`; cookie `dash_session` (HMAC, 30 days, fingerprint of
  password+secret); `/login`, `POST /api/login` (rate-limited), `/api/login/logout`. MCP paths (`mcpOnlyPath`) stay open.
  `DASHBOARD_TRUST_PROXY_HEADER` passes an auth proxy's header. A wrong setting is `broken` → 503 everywhere. Any new open
  path goes in `openPath`, with a reason.
- **Google sign-in help** (`lib/google/sign-in-help.ts`, pure): tokens keep `connectedAt` (refresh carries it; old
  records lack it → no warning). `signInAge` warns from day 6 to 7 → `DashboardData.googleEnding`, a quiet
  `SourceNotice` line; past day 7 still working means not Testing; `GOOGLE_OAUTH_PUBLISHED=true` silences it. OAuth
  errors map to one exact fix + SETUP anchor; the callback puts only a code in `?google=error:<code>`, never Google's
  text. A 403 `SERVICE_DISABLED` throws `GoogleApiDisabledError` from `googleFetch`.
- **Google tokens** (`lib/google/tokens.ts`): Redis when `UPSTASH_REDIS_REST_URL`/`_TOKEN` or `KV_REST_API_URL`/`_TOKEN`
  are set (required on serverless hosts), else gitignored `.data/google-tokens.json`. Every other store follows the same
  rule (Redis key or a `.data/` file).
- Every Gmail/Calendar call goes through `googleFetch`, which attaches the token and on a 401 refreshes once, persists and
  retries; never hand-build an `Authorization` header (a stored `expiresAt` isn't proof a token works). It queues Gmail
  reads behind one limiter (8 at a time) and retries rate limits (`lib/google/rate-limit.ts`): Gmail's "slow down" 403
  must never read as rejected credentials; a limit that outlasts the retries comes back as a 429.
- **Docker** (`Dockerfile` multi-stage, standalone server, user `node`, volume `/app/.data`): it sets
  `DASHBOARD_STANDALONE=true`, the only switch for `output: "standalone"` in `next.config.ts`, so Vercel builds are
  unchanged. `docker-compose.yml`: `.env.local` at runtime, port on 127.0.0.1, optional `redis` profile (Redis +
  serverless-redis-http, since the app speaks Upstash REST). Never bake secrets or `.env*` into the image
  (`.dockerignore`). A file read at runtime outside `.data` must be traced into standalone; check `docker build` when
  adding one. Route files export only handlers and route config (shared cookie names are in `lib/oauth-cookies.ts`);
  `npm ci` must pass on Linux. Images: `.github/workflows/release-image.yml` pushes amd64 + arm64 to GHCR on
  `v*.*.*` tags only (never on PRs or main); cutting a release is in SETUP.md → Run with Docker → Releases.
- **Deploy button** (README) prompts only `DASHBOARD_TIMEZONE` (never keys: the deployment isn't locked yet) and
  provisions Upstash via `stores`.
- **One deployment** since 2026-12-17: the private one (all env, behind protection or the login). The public demo project
  was retired to save Vercel deploys; demo mode (no keys) still works locally and for self-hosters. Never put `LLM_*` keys
  on a demo. `vercel.json` deploys only `main` and skips docs-only commits.

## Pages and layout

- **Navigation:** the left icon rail `DashboardNav` is archived (kept, not rendered); `.dashboard-content` takes the
  full width (`page-shell.css`, imported by `Footline`). The footer ⚙ leads to the other pages. Health and Settings have
  a "← My day" back link (`PageBack.tsx`). **One footer everywhere:** `Footline` (`left`, `page`, optional `health` dot
  and `stamp`); only My day has the Connections dot and "Refreshed". `Footline` also mounts ⌘K, the `?` shortcuts
  overlay and Quick Add.
- **My day (classic layout):** top card (`settings.topRow`), the prompt slot (below), then the messages bar:
  `MessagesStrip` when `features.composio`, else `AttentionStrip`; then `DayCalendar` beside `TaskList` in `.twocol`
  (`SplitColumns`), then `WeekStrip`. **Widgets** (`settings.layout = "widgets"`) swaps the bar, `SplitColumns` and
  `WeekStrip` for `WidgetGrid` (below).
- **One prompt slot** (`PromptSlot.tsx`, pure `lib/prompt-slot.ts` `pickPrompt`): above the messages bar, one prompt
  at a time, in `PROMPT_ORDER`: source (`SourceNotice`) → resume (`ResumePrompt`) → review (`ReviewPrompt`) → weekly
  (`WeeklyPrompt`) → highlight ("Do next", `DoNextPin`) → since (`SinceLastLook`). The rest wait behind a quiet "n more"
  that opens them in place. Each prompt is a `use…` hook saying whether it has something (so its state keeps running
  while hidden) plus a plain view. A broken source is first, so it is never behind "n more". A new banner that wants
  the first screen joins `PROMPT_ORDER` (with a DESIGN_LOG entry), never mounts beside the slot.
- **Overdue in one place:** while the task card's Overdue group shows (`overdueInList`), `OverdueChip` and the morning
  `ReviewPrompt` stand down.
- **Archived components (kept in the repo, not rendered):** `DashboardNav`, `DayArc` (and its `.dayarc*` CSS),
  `PlanCard` (so "Plan with AI" has no UI; `/api/plan/suggest` still exists) and `EmailList` (replies are reachable via
  the reply queue). To bring one back, render it in `Dashboard.tsx`.
- **SplitColumns** (`lib/split.ts`): a hidden handle in the gap (shown on hover/focus) drags or arrow-keys the calendar's
  share, 35–70%, default 56%; double-click/Enter resets; `settings.split`, `?split=`; no handle when the cards stack.
- **Widgets layout (prototype):** `WidgetGrid.tsx`, a fixed 12-col grid of 72px rows; each `Placement` has x/y/w/h and
  nothing reflows (`lib/widgets.ts`: `fits`, `moveTo`, `resizeTo` stop at neighbours; `parseLayout` places old
  order-only layouts). Saved as `settings.widgets`. Editing: sticky bar, blueprint cells + drop preview, pointer gestures
  measured from their start in page coords, edge handles, size menu, gallery, "−" with `offerUndo`. Messages is a widget
  (`MessagesStrip widget`, needs comms). Phone width: reading order, 2 columns, no editing; widgets with min width ≥3 span
  both (`narrowSpan(w, id)`). **Forms:** `widgetForm(id, w, h)` → `data-form` tokens + `useWidgetSize()`
  (`WidgetSize.tsx`): calendar agenda/row/day/ahead (`CalendarWidget.tsx`, `lib/calendar-agenda.ts`), tasks
  short/narrow/wide/list, messages strip/compact/full/narrow; CSS in "WIDGET FORMS" in `globals.css`. A new size rule
  needs a form, not a squeeze.
- **Tablets** ("TABLET" block in `globals.css`): portrait 700–1100px keeps calendar and tasks side by side (the owner's
  choice over stacking), both as tall as the screen allows (`--twocol-cap`), each scrolling inside, split handle kept.
  The top card stays one row there and in touch landscape ≤900px tall. `pointer: coarse` ≥700px gets larger row type, a
  64px hour gutter, 44px targets, no sticky task hover and a softer dark ink. Phones (<700) and pointer desktops are
  untouched.
- **Health page** (`/health`): see "Health" below. **`/health` is a 404** and out of ⌘K unless `features.health` (Hevy,
  FatSecret, or `NEXT_PUBLIC_HEALTH_REST_DAYS`/`NEXT_PUBLIC_NUTRITION_GOALS` set).
- **Function over polish:** nothing decorative may push actionable content off the first screen.

## Visual system

- The UI began as a reproduction of the Claude Design source "Morning Dashboard v2.dc.html" (project
  `0e114d1c-17f4-4cf4-9af5-6e2d7e880dc0`); its class names and stylesheet structure are still the base of
  `src/app/globals.css`, but it **deliberately departs** from the reference. Don't "restore" the reference tokens.
- **Palettes:** light and dark are separate palettes. Light "Clean daylight" (canvas `#F6F5F1`, surface `#FFFEFB`, ink
  `#24262A`, sage accent `#4F725C`, **no blue**: someday priority and meetings are plum, neutral status grey); dark is
  warm near-black with teal (`--accent` #4DC3C4). **Desert clay** (sand, terracotta accent, wine-crimson urgent) is
  opt-in (`settings.lightPalette`, `?palette=clay`) → `data-palette` on `.morning`; its block at the end of
  `globals.css` only matches while light shows and sets tokens on `:root` via `:has()` so popovers follow. Any new
  light-only hardcoded color needs a clay counterpart. The only blue in light: Todoist's P3 ring and the opt-in pale-blue
  light sky.
- **Card opacity** (2026-12-20, `settings.cardOpacity` / `glassOpacity` → `data-cards` / `data-glass` on every page's
  `.morning`, My day, Health and Settings alike): steps live in the "⚙ Card opacity" block near the end of `globals.css`,
  deeper in light/clay than dark (their daytime sky is close to the card color). Both are in the ⚙ quick menu
  (`quickRows`, which shows a setting's hidden note instead of its control). A `ChoiceDef.preview` attribute makes
  `Segmented` preview on hover/focus via `lib/live-preview.ts` (DOM attribute only, restored on leave/Esc/unmount,
  kept on click, then saved through `writePrefs`). `stampChanges` never stamps below the browser's known stamp.
- **Style "clean"** (default; `settings.look`, `?look=clean`): `.morning--clean` layer — Todoist-like structure (bold
  sentence-case headings, hairlines, a colored bar as the only category marker, text buttons, flat cards). "cards" is the
  opt-in alternative.
- **Marker vs. text colors:** `--mark-*` tokens (negative/warning/neutral/meeting/focus/personal) are bright hues for
  non-text marks only (bars, dots, light tints). Text uses the darker readable tokens (`--negative`, `--ink-soft`, …).
  Each light palette and dark sets its own `--mark-*`. `.oc--<outcome>` (AI outcome colors) use `--ev-*` hues, marks only.
- **Filled buttons:** label in `--surface`, never `#fff`; fill via `--btn-fill`; hover `--btn-fill-hover` (fill mixed 14%
  toward `--ink`), never `brightness()` or a `--surface-2` swap.
- 12/8/6px radii; no card shadow in dark, two soft levels in light (`--shadow` cards, `--shadow-pop` popovers); light
  secondary text held to ~6–8:1; selected chips carry a border + bold, not tint alone; a global accent-colored focus ring.
- **Surfaces:** Solid is the default; **Glass** (`.morning--glass`, `settings.surface`, `--glass-*` tokens,
  `:root:has(.morning--glass)`) is opt-in and falls back to solid under `prefers-reduced-transparency` /
  `prefers-contrast: more`.
- **Card opacity** (one control, a value per surface, both in the last block of `globals.css`; every card follows it,
  the top card too). Solid: `settings.cardOpacity`, `?opacity=solid|subtle|sheer|frosted` → `data-cards` (100% default,
  97%, 85% + blur, 60% + blur), shown only with the Scene background and Motion on. Glass: `settings.glassOpacity`,
  `?glass=clear|frosted|milky|solid` → `data-glass`, overriding `--glass-fill` on `.morning` (frosted default; solid =
  `--surface`); popovers keep `--glass-fill-strong`. Both go solid under reduced transparency / more contrast.
- Additions not in the reference, kept token-only (marked sections at the end of `globals.css`): per-card empty states
  (`.card__empty`), the `StaleTag` "Sample"/"As of" marker, the glass layer, and the sections named in this file.
- **Sky themes** (`settings.skyTheme`, `?skytheme=plain`, default "time"): `lib/day-part.ts` `dayPart()` gives
  dawn/morning/noon/afternoon/golden/dusk/night from the real sunrise/sunset, `skyTime()` adds the sun's position;
  `WeatherScene` takes it as `time` (`data-part`, `--sun-x/y`). Palettes are `--sky-*` per part in "SKY THEMES" (light,
  clay, dark, in that order); weather only veils them (`--veil`, `--glow`). Colors the sky only, never cards or accents.
  `?part=golden` previews; `/sky?mode=dark|light|clay` is the dev-only contact sheet. **Sky time** (`settings.skyPart`,
  `?skypart=`) and **Sky weather** (`settings.skyWeather`, `?skyweather=`) hold the sky at a pick ("auto" default) and
  change the sky only, never the clock, greeting or forecast text, so scenes get `isDay` and `time` from `sceneSky()`.
  Night means the original sky and always shows the page dark. **Night has no theme:** `sceneSky()` drops `time` then;
  don't add a night palette. Partly cloudy, overcast and fog draw as clear under sky themes (not offered in Sky
  weather; Plain keeps them). Clear mornings–afternoons get `Puff` clouds and birds; noon and afternoon get pale blue in
  light (default; **Light sky** `settings.lightSky`, `?lightsky=cream`, with a clay counterpart) and blue in dark.
  `Ambient` wears the same skies (`.ambient--sky`); its old sun-driven look remains under Plain. Glass's `SkyTint` is
  separate. On Glass the top card draws its own sky at 45%; on Solid the top card's own scene (and the classic
  `.hello`/`.weather` scenes) is hidden. The page `WeatherScene` adds meteors on clear nights and sunbeams on clear days;
  `MeteorField` cuts every `.card`/`.attn` out of the meteor layer (clip-path, re-measured on scroll/resize).
- **Top row** (`settings.topRow`, default "simple"): "unified" (`TopUnified`: one scenic card, greeting, clock, one-line
  weather, the day's temperature curve `TempCurve` as a full-width band), "simple" (now, high/low, one rain-or-wind line
  from `simpleOutlook`), "brief" (up to four lines from `briefLines()`, `lib/weather-brief.ts`, fed by optional
  `Weather` fields from `restOfToday()` in `open-meteo.ts`), or "classic" (`HelloCard` + `WeatherCard`). `?now=14.5`
  previews another hour.
- **Logo** (2026-12-17): `Brand.tsx` ("Horizon tile" mark + "Personal Dashboard" wordmark, token colors) is
  the first row of My day's `.dashboard-content`; `src/app/icon.svg` is the tab icon (own light/dark colors).
  The product name is "Personal Dashboard"; the old name survives only where it refers to the design file.
- **Source logos** (`SourceMark.tsx`): 14px Todoist / Google Calendar logos (`public/icons/`) before the task and
  calendar headings; ⚙ Source logos (`settings.sourceLogos`, `?logos=off`) → `data-logos` hides them.
- **List rows:** replies share one row style (`--row-hover` / `--row-lift`, no dividers, neutral hover, never a colored
  text change). **Tasks mirror the Todoist app** ("TODOIST-STYLE TASK ROWS"): a ring in Todoist's P1–P4 colors
  (`--todo-p1..4`, from `Task.todoistPriority`; the 3-level `priority` merges P2/P3 for filters), "Project / Section"
  right-aligned with the project's color on the `#` (`PROJECT_COLORS` in `todoist.ts`), hairlines, no "Today" on each
  row (only a time, a late date or a deadline), sorted P1→P4.
- **Day note** (`lib/day-note.ts`): voices via `settings.noteStyle` (timely default / gentle / plain); the task name is
  wrapped `**…**` and `splitNote` bolds it (the AI prompt asks for the same marker); no quotes around names. From
  `settings.windDown` (default 21) the note is a fixed wind-down line (no AI call); before it, free time is capped at
  wind-down. The note names today's one thing when set (`DayNoteOptions.highlight`).
- **Ambient** (`Ambient.tsx`): a full-screen clock over the sky (`WeatherScene` page variant, `fenced={false}`), opened
  by clicking the clock (`AmbientClock`, Enter/Space too); any key/click exits; `?now=` freezes it. **Glance line**
  (pure `lib/ambient-glance.ts`, `glanceSource(data, choice)`): next event as relative time + the `attentionChips()`
  total ("3 need you", minus "It's fine"/snoozed). Each half only from live data, never the demo. ≤`NEAR_MINUTES` (10)
  to a start it steps up statically (no motion or sound). Tapping the event opens `EventDetail`; the count focuses
  `section.attn`. ⚙ Privacy → Ambient glance (`settings.ambientGlance`, `?glance=names|times|off`).

## Calendar

- **`DayCalendar`** (vertical day view, `HOUR_PX`, overlap lanes from `layoutOverlaps()`, a now line that glides each 15s
  tick and snaps on a jump over 5 min via `nowJumped()` in `use-now.ts`; lands near now). Heading "Today" with Now on
  the right; the Next/Now readout is its own line (`.vcal__upnext`): color bar, label, name, `upNextWhen()`
  (`attention.ts`). Clicking it scrolls to the event and pulses it (`.vcal__event--flash`); × hides it for that event
  (`upNextKey`, `lib/upnext-state.ts`, localStorage `dashboard_hidden_upnext`, 2 days, undo).
  `settings.pastEvents` tucks away events more than ~1h past.
- **"That's the day"** (`EndOfDay`) is all or nothing: `endOfDayShown()` (`day-part.ts`) shows it once it's evening
  (`eveningFrom()`: wind-down or nightfall, whichever is first) and no timed event (free ones too) is ahead or under
  way; then it fills the card (`.vcal--done`). "Today's hours" (or a firm pull up) brings the hours back; "Now" returns
  to the scene. `?now=` holds the calendar at that hour (`TodayInfo.preview`). It shows **Tomorrow at a glance**
  (`tomorrowGlance()`, `lib/tomorrow-glance.ts`) from the week strip and forecast; no extra fetch.
- **Calendar look "google"** (`settings.calLook`, `?cal=google`): `.morning--gcal` layer + `lib/gcal-look.ts`
  (`cascade()`, `hourLabel`, `shortSpan`), applied in `DayCalendar` and `WeekStrip`. Default "dashboard".
- **Event text fit** (`lib/event-fit.ts`, pure; "EVENT TEXT FIT" in `globals.css`): `blockHeight` + `eventFit(h, "day"|"week")`
  → `data-fit` (tiny/small/line/full) and `--title-lines`, shared by `DayCalendar` and `WeekStrip`. Sizes live in that CSS
  block only; a quarter hour must stay ≥12px tall in any grid.
- **Google calendars:** `getAgenda` (`lib/google/calendar.ts`) auto-discovers every calendar the account can see
  (`discoverCalendars`, min role `freeBusyReader`) minus `GOOGLE_CALENDAR_EXCLUDE_IDS`; fetched with
  `Promise.allSettled` so one failing doesn't blank the rest. `AgendaEvent.id` is
  `<encodeURIComponent(calendarId)>:<eventId>` (`compositeId`/`parseCompositeId`): the real calendar id is the only
  thing safe to persist across renders. `getAgenda`/`getWeekAgendas` leave out declined events and timed
  working-location markers. `AgendaEvent.free` stays drawn but is out of conflicts, free gaps and booked hours.
- **Scopes:** `calendar.readonly` + `calendar.events` (not the broader `calendar`). `deleteEvent`/`updateEvent` act on
  one occurrence (`singleEvents=true`).
- **Colors:** each event's `colorId`, else its calendar's `backgroundColor` (snapped by hue), becomes
  `AgendaEvent.color`, a family name (`lib/event-colors.ts`), never Google's hex; blocks carry `data-color`, painted with
  `--ev-<family>` (light and dark sets). It overrides the meeting/focus/personal color only; `kind` still drives labels.
  `GOOGLE_CALENDAR_COLORS` ("Name=family,…") overrides a calendar's color on the dashboard only. No legend.
- **All-day events:** `getAllDayEvents()` → `DashboardData.allDay` (banners in `DayCalendar`) and `allDay: true` entries
  (0–24) in `WeekDay.events`. Never put them in `agenda`: conflicts, next-up and free gaps read it. × on a banner hides
  it from `DayCalendar` only (`lib/banner-state.ts`, localStorage `dashboard_hidden_banners`, 90 days, undo); never
  writes to Google.
- **Calendar links (`ICAL_URLS`)**, server-only, `config.ical`, `features.ical` (counts against demo mode, turns weather
  on): `lib/ical/feed.ts` (10s timeout, 5 MB cap via `readCapped`, 5-min RAM cache, errors scrubbed of the address),
  pure `lib/ical/parse.ts` → `GCalEvent`s (RRULE expanded over today…+6 only). They join as extra calendars with no `id`
  through `mergeAgendas`; with only links, `DashboardData.calendarWritable` is false (no drops/edits) and
  `googleCalendar` false (no Google logo). Connection key `ical` ("Calendar link", group `links`), `IssueService`
  "ical", labelled "Calendar link N". Never log or show an address.
- **Work/school calendars** (Composio) merge into `agenda`/`allDay`/week via `mergeAgendas` (`lib/calendar-merge.ts`,
  uid+start or name+start+end; own copy wins); no `id`, so read-only. Copies at a moved event's old time are dropped first
  (`lib/event-copies.ts`: `AgendaEvent.copy` = invitation + occurrence; highest `SEQUENCE` wins, own copy on a tie;
  `mergeDays` joins all seven days together). Every calendar write calls `calendarChanged()`, never `revalidateTag` alone. The same meeting on two calendars (`sameMeeting`)
  isn't a conflict.
- **Event card:** `EventDetail` opens a Google-style read view (`EventRead.tsx`, `gevent__*` classes) filled by
  `GET /api/events/[id]` (`getEventDetails`: repeat text from `lib/recurrence.ts`, guests + answers, reminders,
  calendar, `canWrite` for "Going?", `canEdit` for edit/delete: organizer, own calendar, or `guestsCanModify`). "Going?"
  is PATCH `rsvp` → `setRsvp` (this occurrence, `sendUpdates=none`). The pencil opens the edit form (`eventedit__*`,
  mirroring `taskedit__*`): name, date/start/end, location, description, delete. Guests, reminders and recurrence aren't
  editable here; `htmlLink` ("Open in Calendar") is the escape hatch. `EventDetail` debounces reschedules (one PATCH);
  events clipped to 00:00/24:00 can't be re-timed here.
- **Join + unanswered invites:** the readout shows a Join pill (`vcal__join`) from 10 min before a meeting with a call
  link until it ends; `j` does the same (not in fields/dialogs, skips `[data-keyscope]`). `joinTarget`
  (`lib/meeting-link.ts`) picks the readout's event or the next call; links come only from `meetingLinkOf` /
  `safeMeetingLink` (https, known hosts). `AgendaEvent.response` is your own answer; `needsAction` is like `free`: every
  busy-time read uses `takesTime` (`lib/event-status.ts`), drawn hatched (`vcal__event--invite`), still in the readout.
  Yes/No/Maybe has undo (PATCH `rsvp: "needsAction"` restores an unanswered one).
- **Meeting prep** (no AI): `EventPrep.tsx` in `EventRead` under the guests, when there are guests besides you.
  `POST /api/events/prep` (`rejectCrossSite`, `rejectInPrivacy`, `parsePrepRequest`) → `getThreadsWith` (`gmail.ts`: one
  thread search + Subject headers, 3 threads) and `searchTaskNames` (`todoist.ts`, whole-word `matchPrepTasks`). Pure
  helpers in `lib/meeting-prep.ts` (≤10 guests, 90 days). Each part null on failure; the Gmail search link always shows.
  Cached per session in the browser; subjects and dates only, never bodies.
- **Planning:** task rows drag onto `DayCalendar` while it's live and writable (`lib/task-drag.ts` holds the task). A
  drop is `POST /api/events` with `taskId`, tagging the event `[todoist:<id>]`; `blockedTasks()` reads it back for "on
  calendar". Never writes to Todoist. HTML5 drag, so mouse only. Dragging a task block (`isTaskBlock`) past the edge
  pops it off as `.vcal__ghost` (portalled, carries `data-theme`); released over `.column--tasks` it deletes the event
  (not the task), with undo. **Put on calendar…** (`TaskMenu` view "calendar", key C) lists `calendarSlots`
  (`lib/calendar-slots.ts`: `freeSpans` from now, quarter-hour, until wind-down or midnight) for `taskMinutes`; a pick is
  the same `POST /api/events`, with Undo. `TaskDetailProvider`'s `planning` prop (null unless the calendar is live and
  privacy is off) gates it. User-initiated only.
- **Event alerts** (`EventAlerts.tsx`, `lib/event-alerts.ts`): opt-in per browser (localStorage `dashboard_alerts`, sent
  keys in `dashboard_alerted`). Never for declined or unanswered (`needsAction`) events; the lead is the event's
  nearest Google reminder within the hour (`AgendaEvent.reminders`, `eventReminders`/`alertLead`), else 10 min. Runs off the real clock in `today.timezone`, not `today.nowHour`, so `?now=` can't fire
  one. Tab must be open; hidden tabs refresh every 5 min.
- **Focus timer** (`Focus.tsx`): local only (localStorage `dashboard_focus`), started from a task's editor ("Focus on
  this"); shows in the calendar header, as a block, and in the tab title. Writes nothing to Google or Todoist.
- **Focus cycle** (2026-12-24, `lib/focus-cycle.ts` pure, `FocusCycle.tsx` header + check-in card, state in `Focus.tsx`):
  focus → AI check-in → break, three blocks then a 20-minute break; ⚙ Focus cycle (`settings.focusCycle`, `?cycle=`)
  30/5/5 default, 45/5/10, 20/5/5. Started from ⌘K ("Start a focus cycle", `FOCUS_CYCLE_EVENT`) or a task's
  "Focus cycle". Timestamps in localStorage `dashboard_focus_cycle` (`settle()` catches up after a reload; "ready" waits
  for a click), tally `dashboard_focus_tally` (14 days), "waiting on" `dashboard_focus_waiting`. The break opens Ambient
  (`AMBIENT_EVENT`) with its countdown. Chime + a notification only when the tab is hidden. The check-in is AI-only
  (owner's call). `readyForDeeper` suggests 45/5/10 after a steady week. Never writes to the calendar.
- **`WeekStrip`** (`lib/week.ts`): today + 6 days, booked hours and tasks due (six extra `getAgenda` calls + one Todoist
  query, all fail-soft; `week` is null when neither source is live). Heavy = `lib/heavy-day.ts` (booked + 30 min/task
  ≥ 6h; shared with the night review).

## Attention, conflicts and the messages bar

- **`AttentionStrip`** (`lib/attention.ts`, shown when Composio isn't set up): conflicts, tight turnarounds (<10 min),
  overdue tasks (one rolled-up line, its chip opens the day review; `Task.overdueDays` is date-based, set in
  `todoist.ts`), replies, at-risk deadlines. `attentionChips()` rolls them into a count per kind (`.attn__chip`; a bar in
  clean, a dot in cards). Reply chips open `ReplyQueue`; a chip with several conflicts lists them first (`ChipItems`).
- **`MessagesStrip`** (when `features.composio`, `COMPOSIO_API_KEY`) replaces it: Slack + work/school Gmail
  (`lib/composio/`) + personal `replies`, one list (`lib/messages.ts`), opening in place into a card. Conflicts/tight
  move to `DayCalendar`'s header (`CalendarAlerts`), overdue and at-risk to `TaskList`'s `.card__alerts`
  (`OverdueChip`, only when the Overdue group doesn't show; `AtRiskChip`). `?comms=preview` = sample rows, `?comms=clear` previews All clear.
- **Inbox is unfiltered:** every inbox conversation shows (read or unread), newest first (`sortMessages` by `Message.at`;
  `sortByUrgency` only for the MCP's focus), one row per thread. Personal leaves out Gmail's Promotions and Social tabs
  (`in:inbox -category:promotions -category:social newer_than:14d`; `GMAIL_QUERY` overrides); work/school take all of
  `in:inbox`. Caps are volume only (personal newest 100 via `MAX_REPLIES`, metadata read 10 at a time; Composio 50 per
  inbox). `looksLikeBulk`/`looksBulk` only set `bulk`, which keeps a row out of background AI triage. Never add a filter
  beyond those tabs that hides inbox mail.
- **People, then Updates** (pure `lib/message-class.ts`): `classifyMessage(headers, labels, source)` sets
  `Message.group`/`Reply.group` in each reader (personal: `List-Unsubscribe`/`Precedence` + labels; Composio
  mail: labels + sender only, its fast fetch has no headers; Slack: bot fields). Updates = Gmail's
  Updates/Forums/Promotions/Social, automated senders, a list header unless Important, Slack bots; unclear is
  People. The open card and `ReplyQueue` list People first, then Updates, each headed with its count
  (`groupByClass`; headings only when Updates exist). A grouping only: every row shows. Separate from `bulk`.
- **Composio** calls all pass `assertAllowed` (`composio/allowlist.ts`) and go through Composio Connect's MCP endpoint
  (`composio/client.ts`, `x-consumer-api-key` = the `ck_` key; `mcp.ts` unwraps; a `data_preview` answer is an error,
  so keep reads small): reads, the Slack read cursor, Gmail INBOX/UNREAD only (per message, or per thread via
  `GMAIL_MODIFY_THREAD_LABELS`), plus Clarify's one to-do label. Never add a send/post/draft/delete tool.
- **Row actions:** writes go through `POST /api/messages/action` (`parseAction`). Archive takes the whole conversation
  (`Message.threadId`; `archiveThread` for personal), like Gmail. Later / Mark read / Make task hide rows via
  `reply-state` (personal by message id, others by `Message.key`). Email "Make task" offers "Add task and archive"
  (archives the thread, undoable) and "Add task only"; the description links back. Row text is the message's own preview
  (`Reply.snippet` for personal); the AI line is extra.
- **Later** (`lib/later.ts`, pure): one click = tomorrow at `settings.dayStart`, ▾ for This afternoon / Tonight / Next
  week; the toast states the real return time (`laterToast`). Snoozes are hide id → epoch ms on the server
  (`later-store.ts`: Redis `dashboard:later` or `.data/later.json`; `GET|POST /api/messages/later`, `rejectCrossSite`,
  `validLaterKey`, `validUntil`), mirrored in localStorage `dashboard_later` (`laterReply`/`cancelLater`/`syncLater` in
  `reply-state.ts`); sample rows stay local. An ended snooze shows "Back from Later" for 2 days (`useReturnedIds`).
- **Full message** (`MessageFull.tsx`): `GET /api/messages/full` (`parseFullRequest`, `rejectCrossSite`) loads personal
  mail via `getMailConversation` (`googleFetch`) and work/school/Slack via `composio/full.ts` (read tools only; a
  too-large thread falls back to the one message, read as metadata headers then a `rfc822msgid:` `GMAIL_FETCH_EMAILS`
  search without payload; Slack threads from `Message.threadTs`). Pure shaping in `lib/full-message.ts`; rendered as
  text only (`linkify`), never provider HTML.
- **All clear** (`MessagesClear`): nothing waiting is one quiet line: a check, "All clear", and the channels in
  `DashboardData.channels` (read this render; a failed Composio read is left out) as muted text. No chips or logos. Same
  bar height; a one-time settle when the last row clears. Taller widgets add a centered check.
- **Reply queue** (`ReplyQueue`): Reply in Gmail, Wait a day, one-click "Reference files" when that label exists
  (`lib/quick-file.ts`), Move…, Archive. AI never gets a one-click archive for a real person's mail (`oneClickAllowed` in
  `lib/triage-safety.ts`); fail toward "person". Reply visibility is shared client state in `lib/reply-state.ts`
  (session-cleared + snoozes in shared state, namespace `snoozed`, on every device); snoozes never touch Gmail.
  Slack rows come from searches that can't tell read from unread, so a row marked read stays hidden only through this.
- **Gmail scope** is `gmail.modify` (labels, archive, drafts). Archive/Move/Restore back
  `/api/messages/action`, `/api/replies/[id]/move`, `/api/replies/[id]/restore`, `/api/replies/meta`
  (`archiveMessage`/`moveMessageToLabel`/`unmoveMessage`/`listGmailLabels` in `lib/google/gmail.ts`). Widening a scope
  needs a fresh consent. Labels are fetched once into a module cache (`loadLabels` in `lib/reply-actions.ts`, on mount)
  so "Move…" never shows its own loading state; a
  cleared row leaves the client list at once, before the background refresh. Email text helpers are pure in
  `lib/google/mail-text.ts`. Gmail links name the connected account (`getAccountEmail`), never `/u/0`.
- **Conflicts** (`freeSpans`/`conflictSpans`/`upNext` in `attention.ts`). "It's fine" on a conflict/tight/run item
  (`okKey`, dated today) is shared across devices: `POST /api/conflicts/ok` → `lib/conflict-ok-store.ts` (Redis set per
  day, 2-day expiry, or `.data/ok-conflicts.json`), read back as `DashboardData.okConflicts` and merged with the
  browser's copy (`lib/conflict-state.ts`). Never writes to Google.
- **Back-to-back runs:** `meetingRuns()` (3+ meetings, each <10 min after the run so far; overlaps chain). One `run`
  item replaces the tight pairs inside it; chip "3 back-to-back 1–4pm" (`compactSpan`) opens `ConflictCard`; `DayCalendar`
  draws a `.vcal__run` bracket. Never books or moves anything.
- **Deadlines at risk** (`lib/deadline-risk.ts`: `deadlineRisk`, `freeMinutesByDay`): a deadline within 2 days with no
  due date on/before it, or duration (else 30 min) > free time until wind-down. Fed by `data.tasks` +
  `DashboardData.deadlineTasks` (`getDeadlineTasks`). Rows get "at risk"; `buildAttention` takes `atRisk` (kind `risk`).
  Warns only.
- **Waiting on others** (`lib/waiting.ts` `pickWaiting`, `getWaiting()`, `DashboardData.waiting`): sent threads with my
  message last, 2–21 days old, that asked something. The chip opens `WaitingList`; Later/Done reuse the reply snooze,
  with undo. Gmail reads only.
- **Since you last looked** (pure `lib/since-last-look.ts`, `SinceLastLook.tsx`): localStorage `dashboard_last_look`
  holds the last-visible time and FNV hashes of message keys, event keys with start/end, and open task ids — never
  content. Back after ≥30 min (≤3 days): one dismissible line. Live slices only; same-day events/tasks only; on tab return
  it waits for the refresh (8s max). Off in privacy mode and the demo.
- **Tab title** (`TabTitle.tsx`, `lib/tab-title.ts` `tabGlance()`): "Event in 12m · 2 due · 1 late" on the minute tick,
  re-applied when Next rewrites `<title>`. `settings.tabTitle` (`?tabtitle=counts|names|off`, default counts); privacy
  mode forces counts; a non-live source adds no part; the demo keeps its title; it stands aside while Focus owns the title.

## Tasks

- **One task menu:** date, priority, deadline and project are always set with Todoist's menu. `TaskMenu` is the pop-up on
  an existing task (right-click, `Popover align="point"`): date shortcuts via PATCH `date` → `rescheduleTask` (keeps time
  + repeat through a Sync `item_update`), P1–P4 via `todoistPriority`, Move to project/section, Duplicate
  (`POST /api/tasks/[id]/duplicate`), Todoist's keys. `TaskFieldsMenu` (same file) is the same thing inside a form,
  writing nothing itself (`onChange`), used by `TaskDetail` and Ramble rows. Clicking a task opens `TaskDetail` (popover
  editor, auto-saves per field); the checkbox completes.
- **Making a task** uses `TaskComposer.tsx`, a copy of Todoist's quick add (name, description, chips for Date, Deadline,
  Priority, Labels, Duration, the project under a hairline; set chips wear Todoist's colors with an ×; date math in
  `lib/task-composer.ts`). `NewTaskForm` ("+ Add task", the Messages task form) and Clarify use it. Any new place that
  makes a task uses it too — except **Quick Add**.
- **Quick Add** (`QuickAdd.tsx`, pure `lib/quick-add.ts`): Q anywhere (not in a field, with a modifier, or while any
  `dialog[open]`/`[role=dialog]` is up) or ⌘K → "Add a task" opens one line in Todoist's quick-add syntax.
  `POST /api/tasks/quick` (`rejectCrossSite`, `features.todoist`, `QUICK_ADD_MAX` 500) → Todoist's `/tasks/quick`
  (`quickAddTask`); Todoist is the parser. `previewQuickAdd` only previews chips (the date as typed, never a computed
  day); the toast reads Todoist's answer (`savedSummary`) and Undo deletes the new task. Mounted in `Footline` when
  Todoist is set up and privacy is off. No AI.
- **Popover editors** save fields on blur; `Popover` blurs the focused field before closing and × buttons call
  `flushFocus()` first. Destructive actions close the card only after the server says ok. `Popover` (portalled, carries
  its own `data-theme`) is the shared shell for `EventDetail` and `TaskDetail`; their `*Provider`s wrap `Dashboard`.
  `hold` keeps it open on outside click/Esc while a form has unsaved content.
- **Undo** (`lib/undo.ts`, `UndoToast`, reverse logic in `lib/task-undo.ts`): one pending offer, eight seconds; writes
  happen at once and undo is a real reverse write. Any new one-click write calls `offerUndo(text, fn)`, unless it can't be
  reversed (deleting a Todoist task keeps a confirm). Reverse routes: `POST /api/tasks/[id]/reopen`,
  `POST /api/replies/[id]/restore`, `POST /api/clarify/thread/[id]` (`restore`), `POST /api/clarify/note/[id]`
  (`restore`, `untrash`), PATCH `/api/events/[id]` `{ restore: true }`.
- **Overdue group** (`splitOverdue`, `lib/overdue-group.ts`, oldest first; open state in localStorage
  `dashboard_overdue_open`): a foldable "Overdue N" above today's rows, with "Reschedule all to today" (▾ for another
  day) and "One by one" (the morning Day review); hidden in privacy mode or when tasks aren't live. Reschedule all
  holds stuck tasks back (`planRescheduleAll` → `splitStuck`) under "Decide these" (Break down opens the task menu /
  Someday / Do now) and says how many in its toast (`rescheduleText`).
- **Bulk moves are one batch:** Reschedule all and the night review's "move the rest" go through `moveTasks`
  (`lib/task-batch.ts`) → `POST /api/tasks/reschedule` → `rescheduleTasks` (one read, one Sync request of `item_update`s,
  pure plan in `lib/tasks/batch-reschedule.ts`), mapped back per task (`readBatchStatus`), each landed move counted like
  a single PATCH (`noteMove`). Undo is the reverse batch (`unmoveTasks`/`undoMoves`). Never loop single PATCHes for a
  bulk move.
- **Moved 3×** (`lib/deferrals.ts` pure, `deferral-store.ts`): `applyTaskEdit` counts each move to a later day
  (`rescheduleTask` returns the old date; earlier takes one off) in Redis `dashboard:deferrals` or `.data/deferrals.json`
  (ids + counts, 60 days, 500 max), fail-soft. `Task.deferrals` via `attachDeferrals`. `isStuck` (≥3): row marker; Day
  review and `TaskMenu` lead with Break it down / Write the first step (`lib/task-steps.ts`, undo deletes them) / Someday
  (`somedayChange`) / Delete; bulk move skips them (`splitStuck`). Neutral, never red.
- **Today's one thing** (`lib/highlight.ts` pure, `highlight-store.ts`, `POST /api/highlight`, `Highlight.tsx`): the Day
  review's end asks for today's (morning) or tomorrow's (night) one thing (`highlightChoices`, `HighlightPick`). Stored
  per date for every device (Redis `dashboard:highlight:<date>`, 3 days, or `.data/highlights.json`): task id + name only,
  never written to Todoist; Undo on every change. `DashboardData.highlights` {today, tomorrow} (privacy keeps ids, not
  names). `HighlightPin` (picked only) sits above the list; the task menu has Make it / Clear. No pick → "Do next" in
  the prompt slot (`DoNextPin`, `useDoNext`): `pickDoNext`/
  `doNextReason` beside `rankTasks` in `lib/mcp/focus.ts` (gaps over `MAX_NAMED_GAP` aren't named), hidden after
  wind-down. It names a gap, never books one.
- **Resume note** (`lib/resume-prompt.ts`, `ResumePrompt.tsx`, `lib/resume-note.ts`): stopping a Focus session started
  from a task, or the task menu's "Where I left off…", asks for one line saved as the description's first line behind
  `RESUME_MARK` (`withResumeNote`, `resumeNoteOf`) via PATCH, with undo; Skip/Esc writes nothing; the row shows it
  (`.task__resume`). **Done today:** `getDoneToday` (`pickDoneToday`, `lib/done-today.ts`) → `DashboardData.doneToday`
  (privacy keeps the count, not names): the footer's "N done today" list and the night review's opening.
- **Durations and capacity:** every "how long is this task" reads `taskMinutes`/`DEFAULT_TASK_MINUTES` (30) from
  `lib/task-minutes.ts`; never redefine the default. `capacityLine` (`lib/capacity.ts`, pure) is the task card
  footer's faint "3h free before wind-down · ~4h planned, 2 without a duration": `freeSpans` now → wind-down,
  open tasks minus those blocked on the calendar; only when tasks and calendar are live, none from wind-down
  on. Informs only: no color for "over", never suggests or books.
- **Day review** (`DayReview.tsx`, `ReviewPrompt.tsx`, `lib/day-review.ts`, `lib/review-state.ts`): takes over the task
  card. Before `settings.windDown` it's "morning" (overdue, Today first); from then "night" (all open tasks, Tomorrow
  first, plus tomorrow's load: `tomorrowLoad`/`loadLine`, heavy makes Next week primary). Opened by the banner or the
  Overdue chip; Later hides the banner until the next `<date>:<mode>` (localStorage `dashboard_review_later`).
  **Day closed** (`lib/day-closed.ts`, `day-closed-state.ts`, `DayClosed.tsx`): finishing the night review stores
  `closedDayFor()` in localStorage `dashboard_day_closed`; `isDayClosed` holds until `settings.dayStart`; the card shows
  Tomorrow at a glance + Reopen (undo); `ReviewPrompt` hides.
- **Weekly review** (`WeeklyReview.tsx`, `lib/weekly-review.ts`, `lib/weekly-review-state.ts`): takes over the task card.
  Steps: Done (`GET /api/review/week` → `getCompletedSince`, read-only, privacy-guarded), Slipped (`slippedTasks`:
  Tomorrow / next Monday / Pick a day / Someday / Delete with confirm), Week ahead (`aheadDays` + `weekShapeLine`;
  suggests, never books), Inbox (Clarify). `WeeklyPrompt` shows per `settings.weeklyReview` ("fri": Fri ≥15:00 through
  Sunday; "sun"; "off"; `?weekly=`) until Later/finish (localStorage `dashboard_weekly_review`, slot = the week's
  Monday). ⌘K "Weekly review" (`event` on My day, else `/?review=week`).
- **Keyboard-first** (`lib/shortcuts.ts` pure): one table (`SHORTCUTS`) drives the day review (`reviewKeyAction`), the
  open Messages card (`messageKeyAction`, `onKeyDown` on `.msgs__body`), the `?` overlay (`ShortcutsOverlay.tsx`) and ⌘K
  entries (`shortcutEntries`, `SHORTCUTS_EVENT`). Keys count only inside a focused `data-keyscope` panel, never in fields
  or with ⌘/Ctrl/Alt (`plainKey`); a handled key calls `preventDefault`. **Single-key shortcuts off** (`settings.singleKeys`,
  `?keys=off`, WCAG 2.1.4): `SingleKeysSync` in `Footline` sets the switch; every listener acting on a character key
  (printable, no ⌘/Ctrl/Alt, ⇧P and ? included) checks `characterKeyAllowed` first. Esc, arrows, Enter and modifier keys
  stay. Any new single-key listener checks it too. Clarify keeps its own keys (an item's key wins
  over Skip via `defaultPrevented`). A new panel key goes in `SHORTCUTS` and its mapping function, with a test.

## Clarify

- **What it is** (`Clarify.tsx`, opened by a faint "Clarify" in the task card's footer, shown only when
  `DashboardData.clarifyCount` > 0, no count on the page): while open (`lib/clarify-open.ts`), `ClarifySwap` replaces the
  calendar and task cards with one wide card: a sticky list of every item (status from `rowStatus`,
  `lib/clarify-view.ts`) beside the open item, any order, J/K/S to move.
- **Suggestion first:** the item leads with a "Suggested" card (`describeSuggestion`) and Accept (`acceptLabel`) / Change
  (A / C); `blocker()` turns Accept into "Fill in the rest". Change, or no suggestion, opens one "What is it?" choice
  holding every outcome. "Accept all ready (N)" asks once, then applies every row `batchReady` accepts (no question, a
  home, a full time; never reply or delete) via `applySuggestion`, with one undo. A suggested task shows in
  `TaskComposer`, editable in place.
- **Items:** Inbox tasks (`getInboxTasks`: no subtasks or repeating tasks), personal threads under `GMAIL_TODO_LABEL`
  (`config.google.todoLabel`, default `@@TO-DO`; `getTodoThreads`), work/school threads under `todoLabelName()`
  (`COMPOSIO_WORK_TODO_LABEL` / `COMPOSIO_SCHOOL_TODO_LABEL`, else `GMAIL_TODO_LABEL`; `getAccountTodo(channel)`), and
  Notion in-tray notes. A missing label throws `MissingLabelError` (`lib/todo-label.ts`) naming the setting and the
  closest label. An item leaves only with a real home: a project other than Inbox, the calendar, a label, or finished.
  Task titles name the work, never "Reply to …": `lib/task-title.ts` (`emailTaskTitle`, `isReplyShaped`) for Messages
  and the reply queue, and Clarify's `taskTitle` (model `task_title`, `titleFor`) when an item becomes a task. Titles are
  editable on every card, and an answer keeps hand edits (`keepEdited`).
  The AI reads `newWords()` (no quoted history or signature); work/school items read their newest message through
  `getComposioMail`, label-checked first. `key_line` must be found in the text (`quoteFrom`). Project and date answers
  are applied locally (`localAnswer`); the count includes work/school to-do mail and the Notion in-tray.
  `/lab/clarify` (`components/lab/`, `lib/clarify-lab.ts`) prototypes three shapes on sample data only: it never reads
  an account or writes; it primes the task editor's project list with sample projects and forgets it on unmount.
- **Routes:** `GET /api/clarify` lists; `GET /api/clarify/message/[id]` loads the text; `POST /api/clarify/thread/[id]`
  clears the to-do label, files it under a label, archives, or restores (work/school: `clear`/`archive`/`restore` only,
  via `setAccountTodo`; `assertAllowed`'s `todoLabel` lets that one `Label_N` change); `POST /api/clarify/note/[id]`
  sorts/restores/trashes/untrashes a note; `POST /api/clarify/suggest` fills the form; `POST /api/clarify/learn` records a
  task-style correction. Writes are clicks on the normal task/event routes. `/api/clarify` and `/suggest` return `issues`
  (`SourceIssue`s), never a vague partial flag; a failed suggestion shows its reason with Try again.
- **AI:** `lib/llm/clarify.ts` sends; the pure prompt and `parseClarify` are in `clarify-parse.ts` (six items per call).
  The model may return `ask` (one question, 2–4 choices) beside its best guess; an answer re-runs that item alone with
  `answers` (refused on a multi-item request), kept in `<my_answers>` after `<item>`, never inside it; prompt text has
  `<`/`>` stripped; `MAX_ROUNDS` (3) then forces a guess. Demo mode serves `lib/clarify-sample.ts`.
- **Fields:** suggestions carry `sectionId`, `taskLabels`, `duration`, `deadline`, `waiting {who, followUp}`,
  `calendarId` (from `ClarifyChoices`: real sections/labels/writable calendars only) and `clash` (server-computed by
  `clashWith` from `getAgenda`, never from the model; `GET /api/events/day` re-checks in the form). Writes go through
  `planTaskEdit`/`planWaiting` (`clarify-batch.ts`), which return the patch and its exact undo; labels are only added.
  `POST /api/events` takes `calendarId`, checked against `listWritableCalendars()`. `planWaiting` titles "I'm waiting on …".
- **Extras:** `ClarifySuggestion.also` holds up to `MAX_EXTRAS` (2) tasks/events (`parseExtras`: events need a full
  time; none for trash). `makeExtras` writes them *before* the main outcome, once (`extrasMade` ref), and a failing main
  outcome takes them back; one undo covers all. `batchReady` needs every extra ready; `markClashes` checks extras too.
- **Accounts:** work/school items carry `account` + `url` (`accountTodoItems`, preview text only); `outcomesFor` limits
  them to task/event/done. No drafts, filing or trash in those inboxes.
- **Notion in-tray** (`lib/notion/`): the data source `NOTION_INTRAY_SOURCE` where its status is Inbox, read with
  `NOTION_TOKEN` (an internal integration; `features.notion`). Names come from the schema (`readNoteSchema`). Kind
  `"note"` keeps `noteType`/`noteProjects` for undo; outcomes task/event/file/done/trash, file = `ClarifySuggestion.notion`
  (an in-tray type, maybe a project). Writes via `setNote`, parent checked first. Every call passes
  `assertNotionAllowed`: reads, updating a note's Status/Type/Project, and trash/untrash only — no page creation, moves,
  permanent deletes or content edits. Notes are never stored.
- **Session:** Later / L hides an item until tomorrow (localStorage `dashboard_clarify_later`, `readLater`/`addLater`, 200
  max, undo); never writes to Todoist or Gmail. Skips last for the session. The end screen groups results with
  `sessionSummary` (`BATCH_RESULT` names bulk-applied outcomes).

## AI

- **Model** (any OpenAI-compatible chat API): `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` in `.env.local` / the private
  deployment only (never the public demo, never `NEXT_PUBLIC_`). `features.llm` + `features.google` gate it
  (`DashboardData.ai`). `npm run llm:models` lists model ids. The day note can use `ANTHROPIC_API_KEY`
  (`lib/anthropic/summary.ts`), else a deterministic sentence.
- **Rules for any AI route:** `guardAi()` (`lib/llm/guard.ts`: fail closed, same-origin, hourly cap); call the model only
  through `lib/llm/client.ts` (no logging, generic errors, input cap; redirects/HTML reported as unavailable); validate
  output on the server; a human click before any write; send the minimum data. Don't pass `temperature` and keep token
  budgets generous (they include hidden reasoning).
- **Screening:** `lib/llm/summary-guard.ts` (pure) drops a model summary or reason with a phone/link/address the message
  lacks, urgent security/payment words, or (summaries) a repeat of the preview; used by `parseTriage`,
  `parseNudge(text, source)`, `parseClarify`'s reason and `attachTriage`. A held summary is stored as `summaryHeld`. The
  row's kicker reads "AI summary · may be wrong" (`AI_LINE_NOTE`). `lib/draft-placeholders.ts` (`findPlaceholders`)
  blocks saving a draft with `[…]`, `{name}`, TODO and the like: `DraftGaps` lists them and `/draft/save` answers 422.
  Any new AI text line or draft save goes through these.
- **Features:** reply drafts (`POST /api/replies/[id]/draft`, `/save` → Gmail *draft*), email → task
  (`POST /api/replies/[id]/task`), `POST /api/plan/suggest` (validated by `schedule-validate.ts`; no UI now), Task Assist
  (`POST /api/tasks/[id]/assist`, `lib/llm/assist.ts`, `parseAssist`; applying is a normal task write), Ramble
  (`POST /api/tasks/ramble`, `Ramble.tsx` + `lib/llm/ramble.ts`, `parseRamble`; browser speech → reviewed tasks), triage
  (`POST /api/replies/triage`, `lib/llm/triage.ts`: one suggestion per email: reply / task / file / archive / leave + a
  reason, `parseTriage`, labels checked against the live Gmail list).
- **Profiles (never in the repo):** the "how I handle email" profile (`lib/llm/email-profile.ts`, Redis
  `dashboard:email-profile` or `.data/email-profile.json`; `npm run email:profile mine|pull|push|show`, Gmail GETs only)
  and the task style (`lib/llm/task-style.ts` pure, capped at `MAX_STYLE_CHARS`; `task-profile.ts`, Redis
  `dashboard:task-profile` / `dashboard:task-corrections` or `.data/`; `npm run task:profile mine|pull|push|show`, Todoist
  GETs only). Every prompt that writes a task appends the style (Clarify, MCP `get_ai_work`, Ramble, Task Assist except
  tips, email → task; `{ priority: false }` where the prompt isn't P1–P4).
- **Background triage** (`lib/llm/background-triage.ts`): each render reads stored results (`storedTriage` →
  `DashboardData.triage` / `.nudges`, no model call; works without `features.llm`); `page.tsx` runs `fillTriage` in
  `after()` for anything new — reply-queue emails, Composio rows (`messageTriageInputs`: preview text only, keyed by
  `Message.key`) and Waiting on threads (`lib/llm/nudge.ts`: follow up or let go, with a pre-written follow-up). Store:
  `lib/llm/triage-store.ts` (Redis `dashboard:triage:*` or `.data/triage.json`, 3 days, model output only; pure helpers in
  `triage-keys.ts`), capped at 60 background calls/hour per instance. `attachTriage` puts the `summary` on rows as the
  "AI" line. The queue seeds from it (`seedTriage`/`cachedTriage`); `/api/replies/triage` is the fallback.
- **Claude first, the `LLM_*` model as backup:** entries Claude saves (MCP `save_ai_suggestions`) carry `by: "claude"`.
  The dashboard's model fills gaps at once but saves only through `writeFallback`, which never overwrites a Claude entry;
  `get_ai_work` treats an unmarked entry as pending, so Claude replaces it on its next run. `/api/clarify/suggest` serves
  kept suggestions first and returns them with an issue when the model fails.
- **Learning loop** (`lib/llm/ai-feedback.ts` pure, `ai-feedback-store.ts`, `/api/ai/feedback`,
  `lib/ai-feedback-client.ts`, `AiLearned.tsx`): acting on a Clarify or Messages suggestion records kept or a correction
  (`{source, item, suggested, chosen}`; Clarify compares `rowSummary`/`choiceSummary`, Messages uses `triageVerdict`).
  Redis `dashboard:ai-corrections` and `dashboard:ai-score` (or `.data/`), 60 per list, 60 days, no message text.
  `readCorrectionsBlock("clarify"|"triage")` joins every Clarify and triage prompt; a weekly re-learn task folds them into
  the profiles. The Clarify pill shows the week's score and lessons, with Forget. The "Or" row offers one-click
  alternatives with letter keys (`QUICK_KEYS`).

## Dashboard MCP

- `POST /api/mcp`: a stateless MCP server. `lib/mcp/protocol.ts` is a hand-rolled JSON-RPC handler (initialize, ping,
  tools/list, tools/call; JSON answers, no SSE or sessions; no SDK). `lib/mcp/access.ts` fails closed: no token → 404; on
  Vercel also needs `DASHBOARD_MCP_REMOTE=true`; a foreign `Origin` → 403; `Authorization: Bearer` compared in equal
  time → 401. `mcpAccess` returns `via: "token"` (main token), `"read"` (`DASHBOARD_MCP_READ_TOKEN`, checked first) or
  `"chat"` (OAuth bearer); `toolsFor("read")` and `toolsFor("chat")` are reads only.
- **Tools** (`lib/mcp/tools.ts`; shapes pure in `lib/mcp/views.ts`): `get_today` (incl. `highlight`/`nextUp`),
  `get_focus` (`lib/mcp/focus.ts`, pure `rankTasks`/`fitInto`: overdue > deadline > due within 3h > priority; 30 min when
  unplanned; suggests, never books), `get_messages`, `get_week`, `get_tomorrow`, `get_health`, `get_clarify_queue`
  (`loadClarifyQueue` in `lib/clarify-queue.ts`, shared with `/api/clarify`, shaped by `clarifyQueueView` with a `how`
  note). A slice that isn't `live` returns nothing plus a note (never sample rows); third-party text carries
  `THIRD_PARTY_NOTE` (`mcp/note.ts`); unexpected errors stay generic. Browser-only check-ins aren't reachable.
- **Writes** only with `DASHBOARD_MCP_WRITES=true` and the main token: Todoist `create_task` / `update_task` /
  `complete_task` / `reopen_task` (+ `list_projects`), no delete. They share the task routes' checks
  (`lib/tasks/validate.ts`) and apply step (`applyTaskEdit`); args map in `lib/mcp/task-args.ts` (P1–P4; `fromMessage`
  adds a server-written source line). Any new write tool reuses an existing route's logic and guards, never sends, never
  books calendar time.
- **Claude as the AI** (`lib/mcp/ai-work.ts`, pure rules in `ai-work-plan.ts`; main token only, no write switch):
  `get_ai_work` gives pending Clarify/triage/nudge batches with the dashboard's own prompts (`buildClarifyPrompt`,
  `buildTriagePrompt`, `buildNudgePrompt`); `save_ai_suggestions` checks the answer with the matching parser, only for
  items waiting now, and writes the triage store (Clarify as raw `c:<id>` entries, re-checked by `parseStoredClarify`).
- **Access log:** `route.ts` wraps each tool (`watched`) and appends a content-free entry (`lib/mcp/access-log.ts`: time,
  tool, `via`, ok, `write`, a Todoist write's `taskId`) to `access-log-store.ts` (Redis list `dashboard:mcp:log`, 200, 14
  days, or `.data/mcp-log.json`). Settings shows the last 20 (`McpCallLog`, `loadMcpLog`). Never log arguments, results
  or text.
- **Claude chat sign-in** (`lib/mcp/oauth.ts` pure, `oauth-store.ts`): an MCP-only Vercel project
  (`DASHBOARD_MCP_ONLY=true`, and any request for `DASHBOARD_MCP_PUBLIC_URL`'s host, `mcpOnlyPath` in `proxy.ts`) serves
  `/api/mcp`, `/api/mcp/oauth/authorize|token`, `/.well-known/oauth-*`. `authorize` → the private deployment's
  `/mcp/approve` (behind its protection) → `POST /api/mcp/oauth/consent` (Origin required) → one-time code to
  `REDIRECT_URIS` only. Tokens hashed, grant-bound; `POST /api/mcp/oauth/revoke` deletes the grant. Never add dynamic
  registration, a non-Claude redirect, or remote writes without a design entry.

## Privacy mode

- ⚙ Privacy, ⇧P, `?privacy=on`, `settings.privacy` in the cookie. `page.tsx` runs `redactDashboard` (`lib/privacy.ts`,
  pure) before rendering, so names, places, senders, subjects, previews, project names, links, event ids (they hold the
  calendar's address) and AI triage/nudges never reach the browser. It keeps times, colors, kinds, counts, P1–P4,
  deadlines, due times, overdue days, channels and ages. "It's fine" keys are rewritten to the redacted names
  (`redactOkKeys`); events at identical times get "Busy", "Busy 2" so double bookings stay conflicts. Health renders
  `HealthPrivate` from `healthPrivateSummary` (counts only).
- On the client, `PrivacyProvider`/`usePrivacy` (`components/Privacy.tsx`) keeps details shut: Event/TaskDetail `open`,
  the task menu, drag, Add task, Quick Add, Ramble, Clarify, day review, reply queue, Waiting on, message rows.
  `PrivacyControl` is the badge and the ⇧P listener. Detail routes call `rejectInPrivacy` (`lib/privacy-guard.ts`: cookie
  or the Referer's `?privacy=`, 423).
- **Any new field with people's text gets redacted there; any new detail route gets the guard.**

## Health

- `components/health/HealthDashboard.tsx` renders real Hevy training/strength plus browser-local check-ins; only an
  unconfigured/forced demo shows sample training and sleep. The scenic header and Ambient stay on My day; Health starts
  with a compact title, then `TodayActions.tsx`: today's weekday-matched Hevy routine (`lib/health-schedule.ts` matches
  weekday names/abbreviations in saved routines), completed sessions, nutrition against daily goals, tappable water
  bottles with the remaining target, and a recovery check-in. Weekly status, timeline and progression sit below
  "Patterns & progress".
- Never infer a prescribed daily workout from Hevy history or label an unlogged routine as completed. `workoutPlans` in
  the browser journal retains up to 90 dated choices. Today's nutrition link resets historical browsing to today.
- Rest days come from `NEXT_PUBLIC_HEALTH_REST_DAYS` (`lib/owner-prefs.ts`, none by default); on one, hide the workout
  card without a matched routine or a session today. Weekly target is five distinct training days, not session count.
  Nutrition goals are user-provided (`NEXT_PUBLIC_NUTRITION_GOALS`, none by default), editable alongside optional
  carbs/fat; a versioned journal migration applies configured goals once while preserving later edits.
- Progression (`lib/health-progress.ts`): one matching-rep series per exercise, median percentage change, directional
  bars, a training map; sparse comparisons and coverage stay explicit; individual lift charts expand on demand.
- `lib/health.ts`: view model, sample records, validation, 90-entry retention. localStorage `dashboard_health_v1` holds
  goals and dated check-ins; never mix these with sample trend records.
- **Hevy** (`lib/hevy/client.ts`, server-only GETs: workout count/history, routines, exercise metadata). `HEVY_API_KEY`
  only in `.env.local`/the private deployment. `/api/health/hevy` checks access without exposing the key or raw
  workouts; forced demo disables calls. `lib/hevy/data.ts` loads complete history, normalizes local dates, caches
  workouts in RAM 5 min and templates an hour, labels stale reads (≤24h). No disk/Redis workout storage. Strength
  compares the same exercise and rep count on actual dates; warm-ups/assistance excluded. Keep empty/unavailable states
  distinct from demo. Sleep comes from manual check-ins in the connected view.
- **FatSecret** (`lib/fatsecret/client.ts`): server-only OAuth 2.0 app token (basic scope); never expose tokens through
  `/api/health/fatsecret`, which checks application auth only. Existing food diaries need OAuth 1.0 consumer credentials
  plus account delegation via `/health/connect/fatsecret`; never create an empty API profile as a substitute. Browser-bound
  single-use request tokens; encrypted server token storage (`token-store.ts`; private Redis required on Vercel).
  `lib/fatsecret/data.ts` returns pending states until authorization exists, then reads today's entries and twelve weeks
  of daily summaries, cached in RAM 5 min. `ConnectedHealth.tsx` joins local dates via `lib/health-timeline.ts`; historical
  meal details load on selection via the guarded day route. Never persist nutrition in Redis/files/localStorage; only
  encrypted account credentials belong in the token store. Attribute FatSecret where data appears. `lib/nutrition.ts`
  is the provider-independent model; only targets go into the local journal, never meals. Preserve unknown versus zero
  and label today's intake as logged so far. Research and API limits: `docs/fatsecret-integration.md`.
