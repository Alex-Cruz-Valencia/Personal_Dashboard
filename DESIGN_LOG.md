# Design Log

A running record of the product/design decisions behind this dashboard —
UI, UX, and user-flow choices, not just visual ones — not the code changes
themselves (git history already has those), but the *why*: the problem
noticed, the options weighed, and the reasoning behind what shipped. Kept
for retrospectives, write-ups, and interview prep.

Newest first. Each entry:

```
## YYYY-MM-DD — Short title

**Problem / trigger** — what prompted this
**Decision** — what we did
**Reasoning** — why this over the alternatives
**Alternatives considered** — what else was on the table, and why not (if any)
**Tradeoffs / open questions** — what this costs, or what's still unresolved
```

## 2026-12-31 — Event text fits its block

**Problem / trigger** — Event names kept one size however short the event was. A 15-minute event was drawn taller than
its slot, clipped its own name and covered the next one. The owner asked for Google Calendar's behavior: type that
shrinks so several events fit in a short stretch.

**Decision** — Type steps down with the block's height (`lib/event-fit.ts`): normal, small, then tiny, with the start
time after the name on one line. A 15-minute block now stays inside its slot. Tall blocks let the name wrap, which
helps most when events sit side by side. The expanded week grid went from 34 to 48px an hour and the one-day grid from
44 to 52px, because a quarter hour was too thin for any readable type.

**Reasoning** — Steps rather than a continuous scale: blocks of similar length look alike, and each step is a checked
size. The floor is 10px in the week and 10.5px in the day view (11px on touch tablets); below that, a block keeps its
minimum height and may touch the next one.

**Alternatives considered** — A taller day view for everyone: more scrolling to solve a problem only short events have.

**Tradeoffs / open questions** — 15-minute events are a smaller target than before (13px, was 20px), as in Google
Calendar. The expanded week is about 40% taller.

## 2026-12-31 — A rescheduled event shows once

**Problem / trigger** — After rescheduling an event, the dashboard showed it at both the old and the new time. The
same meeting is read from several calendars (Google, work/school, calendar links), each refreshed on its own schedule,
and copies were matched by invitation *and start time*, so a copy that hadn't caught up looked like another meeting.

**Decision** — Copies are matched by invitation and occurrence, which a move doesn't change. When their times differ,
the highest invitation revision (iCalendar `SEQUENCE`) is right; on a tie, the dashboard's own Google copy. The seven
days are compared together, so a meeting moved to another day leaves its old one. A calendar write from the dashboard
also drops the saved work and school reads.

**Reasoning** — "Own copy always wins" is simpler, but Google refreshes calendars subscribed by link only every few
hours, so it could hide the right time and show the wrong one.

**Alternatives considered** — Shorter caches: more requests, and the copies would still disagree for a while.

**Tradeoffs / open questions** — A repeating event is matched by its original day, so a whole series moved to another
weekday can still show twice until the slower calendar refreshes (up to 5 minutes).

## 2026-12-24 — Focus cycle: focus, an AI check-in, a break

**Problem / trigger** — The owner bounces between their own work and checking on AI tools running in the background,
and every glance costs their place in the work. They asked for a structured rhythm that protects focus, still allows
checking on agents now and then, and makes room for real breaks, starting from a 20 / 5 / 5 idea.

**Decision** — A cycle mode for the existing Focus timer (research: `research-2026-12-24-focus-cycle.md`):
- **30 / 5 / 5 by default**, three blocks then a 20-minute break; 45 / 5 / 10 and 20 / 5 / 5 under ⚙ Focus cycle.
- **Focus** shows the countdown in the calendar header and the tab title, and draws on the calendar like a focus
  session. "+10" once per block; "Check now" ends it early and is counted.
- **The AI check-in** comes before the break, with a 5-minute hard stop. It asks where you stopped (one line, shown in
  the next block), lists what you're waiting on (typed by you), and shows the day's tally. AI only: Slack and mail stay
  out of it to keep the slot short (owner's call).
- **The break** opens Ambient with a countdown and "stand up, look away, move". The next block starts only on a click.
- A soft two-note chime at each change, and a system notification only when the tab is hidden.
- Local to this browser: timestamps in localStorage, so a reload lands in the right phase. Nothing written to the
  calendar or Todoist.

**Reasoning** — Batching checks into one slot is the best-supported part of the idea (attention residue, notification
batching). 20 minutes leaves little real work after getting back into a hard task; no block length is proven best, so
30 was picked for re-entry cost and agent run times, with 45 as the goal. Writing down where you stopped is the
cheapest well-supported way to let go of unfinished work. Waiting for a click after the break keeps the timer honest
when you're away.

**Alternatives considered** — 20 / 5 / 5 as the default (kept as a preset). Breaks before check-ins (the break would
fill with checking). Pushing agent completions as they happen (that's the interruption the cycle exists to stop).
Calendar blocks for each phase (the owner dislikes time blocking). Including Slack and mail in the check-in.

**Tradeoffs / open questions** — One browser only for now; the iPad doesn't see the phase. The "waiting on" list is
manual until agent hooks exist. The dashboard's silence doesn't help much unless the Claude app and Slack are also
silenced during focus (the owner will use a macOS Focus mode). When to move to 45 / 5 / 10: the check-in suggests it
after a steady week (12+ blocks, under 1 in 5 checked early or running over), with a Todoist reminder on 2027-01-07.

## 2026-12-23 — Clarify reads the whole email, and answers what it can by itself

**Problem / trigger** — The research round's next fixes (B-23), each about the AI or the person working from too
little. Work and school mail reached the AI and the card as Gmail's ~200-character preview. Personal mail went whole,
quoted history and all, and was cut to fit, so a long thread could spend the budget on old messages. A task made from
an email kept only a link back, not what was asked. Typing a title the email already says was the slowest step. The
Clarify link's count left out Notion notes and work/school mail, so it could vanish while items waited. Tapping a
project the AI offered still waited on a second model call.

**Decision** —
- Work and school: the newest message whole, through Composio's thread read (`getComposioMail`, the reader Messages
  already uses), for the AI (`loadClarifyInput`) and the card (`/api/clarify/message/[id]?account=&thread=`, only for
  a conversation still under that inbox's to-do label). The preview stays as the fallback.
- What the AI reads is `newWords()`: quoted history (`splitQuoted`) and the signature (`dropSignature`) cut before
  the length cap.
- The AI returns `key_line`, the sentence that says what's asked. It's kept only if it's really in the text
  (`quoteFrom`), and goes into the new task's description in quotes, above the link back.
- Select words in the email or note: "Use … as the title" (`titleFromSelection` takes off "Can you" and the question
  mark). On a reply, file or done it turns the item into a task. "Add it as another task" puts the words in the
  item's extras instead, listed with an × and made with the rest (same undo) when the item is finished.
- The count adds work and school to-do mail (cached 60s already) and the Notion in-tray (`countInTray`, cached 5
  minutes, forgotten when Clarify sorts a note).
- `localAnswer`: an answer that is exactly a project (or "Project / Section") on a task, or a plain date (today,
  tomorrow, a weekday, next week, YYYY-MM-DD) on a task or event, is applied in the browser. Anything else still goes
  to the model.

**Reasoning** — Each fix shortens the path from "the email says X" to a task that says X, without changing the
shape of Clarify, which waits on the lab.

**Alternatives considered** — The whole work/school thread rather than the newest message: more tokens for little
gain, since the label sits on the newest. A model-written summary in the description: could be wrong; a quote can't.
Local answers for any choice: a sentence answer needs the model.

**Tradeoffs / open questions** — Each work/school item opened costs one more Composio read (cached two minutes). A
reply whose signature starts with a bare name, not "-- ", keeps it. A weekday answer on that same weekday means next
week.

## 2026-12-23 — Clarify lab: three shapes to try side by side before choosing one

**Problem / trigger** — The Clarify research round left two open questions after the title fixes (B-23). Is a
one-card-at-a-time review the wrong shape? Is a separate Clarify mode the problem in the first place? Answering
them by argument would mean rebuilding the real Clarify on a guess.

**Decision** — `/lab/clarify`, a dev-and-demo page that runs three prototype shapes on the same nine sample
items, with a tally of clicks, keys and time per run and a log of what the real Clarify would have done:
- **Everything is the editor**: one item at a time, opened straight into the Todoist-style editor with the AI's
  guess already filled in. The outcome is a chip row (1–8), ⌘↵ finishes from anywhere on the page.
- **List mode**: the whole queue as rows. The title is an input; the outcome, project and date are selects beside
  it. Enter finishes a row, and "Finish all ready" takes every row that needs nothing more.
- **In place**: no mode. Inbox tasks sit in the task card and to-do mail and notes in Messages, each with the AI's
  suggestion as one line and a ✓. Clicking the row opens a small editor there.
All three let you select words in the email and use them as the title (B-23's "select text", tried here first).
Nothing in the lab reads an account or writes anywhere; `lib/clarify-lab.ts` holds the shared draft logic, tested.

**Reasoning** — A week of using the title fixes, plus one timed run of each shape on the same items, gives a
concrete basis for the choice. Sample data keeps it safe on any deployment and makes runs comparable.

**Alternatives considered** — Building one shape into the real Clarify behind a setting: slower to compare, and
each needs real writes. A Figma-style mock: can't measure keys or feel the editor.

**Tradeoffs / open questions** — Sample items are tidier than a real inbox. The lab skips extras (the second task
an email can make) and the AI's question step. In place shows two static rows of "real" work, not the real cards.

## 2026-12-23 — Tasks from email are named for the work, and every title is editable

**Problem / trigger** — The owner wasn't using Clarify: "if I want to change the title, I'd like to change the title",
and an email that really holds a task became "Reply to Dana: …". A 20-researcher review (owner, newcomer and lead
judges; code claims checked) found the causes. Messages' Make task and the reply queue started every task from a fixed
`Reply to <name>: <subject>` template, and Messages never asked the AI. Clarify's AI gave one title per item, so
turning an event or reply into a task carried that title over. Only a ready task suggestion had an editable title:
waiting, someday, event and a task still missing its project showed a quoted, read-only title behind "Change" or "Fill
in the rest". Answering the AI's question re-filled every field, wiping what had been typed.

**Decision** —
- `lib/task-title.ts`: a task from an email starts from the AI's title when it names work, else the subject without
  Re:/Fwd:; a Slack message starts from its first sentence. A title that only says reply/respond/answer is never used.
  Messages reads a personal email for its task as Make task opens (as the reply queue now always does).
- Clarify's AI returns `task_title` beside `title`: the item as a task, whatever the outcome. `parseClarify` swaps a
  reply-shaped task title for it (or the subject), and stored entries without it fall back the same way. The prompt
  asks for the work the email asks of me, with three short examples. Picking Task on an event or reply takes it
  (`titleFor`), unless the title was edited.
- The title is editable in place on task, event, waiting and someday cards. Enter accepts, Esc restores the
  suggestion, clicking the item's heading or pressing C goes to it. Someday now saves a changed title, with undo.
- A task card always shows the Todoist-style editor, even before it has a project; "Fill in the rest" is gone for
  tasks, and A on an unready card says what's missing.
- An answer fills only the fields not changed by hand (`keepEdited`). A changed title counts as a correction in
  the learning loop. Archive/trash from the Or row no longer makes the item's extra tasks.
- Keys: S is only Someday (J / ↓ skip), letter keys don't fire inside the editor's chips and menus, and Esc with
  changes on the item asks once before leaving.

**Reasoning** — Both complaints were about the starting point and the cost of a fix, not about the AI being smart
enough. Fixing titles at the source and making editing as cheap as accepting attacks the reason Clarify felt
cumbersome, without a redesign. Todoist's own Gmail add-on starts from the subject and lets you edit before saving.

**Alternatives considered** — Prototyping a new shape first ("everything is the editor", list mode, processing in
place, or sending all to Todoist): kept for after a week of use (BACKLOG B-23). Letting the model keep "Reply to"
titles for conversational mail: the reply outcome already covers answering; a task names the work.

**Tradeoffs / open questions** — Work and school mail still gives the AI only Gmail's preview, and bodies are cut
short with quoted history, so some task titles will still be thin (B-23). Messages now spends one AI call when Make
task opens on personal mail. The subject is a vague title for "Quick question" mail, but it's selected for editing.

## 2026-12-21 — "Do next" can be turned off

**Problem / trigger** — The rule-based "Do next" card above Messages (`DoNextPin`, the prompt slot's `highlight`
prompt) shows whenever nothing is picked as today's one thing. The user wanted it optional, switchable in settings.

**Decision** — A new ⚙ **Do next** setting (`settings.doNext`, `?donext=off`, default On) in General and in the quick
menu. Off makes the prompt slot never offer the `highlight` prompt, so the next prompt in line (or nothing) takes the
space. It syncs between devices like other settings. Today's one thing (`HighlightPin`), the "Do next" widget in the
Widgets layout and the MCP's `get_focus` are untouched.

**Reasoning** — An on/off choice beside Single-key shortcuts and Weekly review matches how other optional prompts are
turned off. Gating the prompt's "wants" rather than hiding its markup keeps "n more" counts honest.

**Alternatives considered** — A per-day "dismiss" on the card: it would come back every morning, which isn't what was
asked. Folding it into Density (Focused): it mixes two unrelated choices.

**Tradeoffs / open questions** — The Widgets layout's "Do next" widget is still added or removed in Edit widgets, not
by this setting.

## 2026-12-20 — Card opacity you can see, previewed on the real page

**Problem / trigger** — Changing ⚙ Card opacity showed no visible difference. Three causes: (1) in light and Desert
clay the daytime sky behind the cards is nearly the cards' own cream, so mixing them at 85% or 60% looked the same as
100%; (2) the steps were too close (Subtle was 97% against Solid's 100%) and Sheer's 8px blur smeared away the clouds
it was meant to show; (3) the Health page never carried `data-cards` / `data-glass`, so the setting did nothing there.
And the only place to change it was the Settings page, away from the dashboard it affects. The cross-device sync
(2026-12-17) wasn't the cause, but it had a related hole: a change stamped by a device whose clock runs behind could lose to
an older value from another device and be handed straight back.

**Decision** — Recalibrate the steps so each is visible: dark 100/90/78/60, light and clay 100/80/60/40, with lighter blur
(4px / 2px). Health gets the attributes. Card opacity (and Glass's own) joins the ⚙ quick menu, and pointing at or
focusing a choice there, or on the Settings page, sets the attribute on the live page at once
(`lib/live-preview.ts`). Moving away, Esc or closing the menu puts it back, and clicking keeps it and saves through the
normal settings path, so it syncs. Where it can't apply (Plain background or Still), the ⚙ menu shows the existing note
instead of the control. Change stamps now never go backwards: a change gets one past the stamp this browser already
holds for that setting, if that's later than its clock.

**Reasoning** — Opacity is judged against the real sky and real content, which a swatch can't reproduce. The ⚙ menu
sits over the dashboard, so the page itself becomes the preview. Hover and focus are enough for a choice of four
values, without an extra "Apply" step. Light needs deeper steps than dark because there's less contrast to reveal. Ink
stays dark on pale, so text stays readable at 40%.

**Alternatives** — A continuous slider: finer than the four named steps need, and it would need a new numeric setting
and migration. A mini preview of cards over a copy of the sky inside Settings: a second scene to keep in sync, and
still not the real page. A single alpha shared by every theme: either invisible in light or too see-through in dark.

**Tradeoffs / open questions** — Hover preview has no equivalent on touch (a tap picks; tapping another choice is
cheap and undoable by tapping back). In light at midday the change is still gentler than in dark, because the sky is
pale by design (no blue in light). A setting pinned by the URL (`?opacity=`) previews but won't save visibly until
the parameter goes. The Settings page already says so.

## 2026-12-17 — Settings and hidden rows follow you between devices

**Problem / trigger** — "Mark read" on a Slack message on the laptop, and the iPad still showed it. Slack's read
cursor was being set, but the Slack rows come from `to:me` and mention searches, which can't tell read from unread;
the row only disappeared because of a 30-day hide in that browser's localStorage. The same was true of "Make task",
"Wait a day", Waiting "Done", hidden banners, the review prompts' "Later", the closed day and Clarify skips. Settings
lived in a per-browser cookie, so the iPad kept its own theme and layout.

**Decision** — Two small shared stores, both in the existing Redis (or `.data/` locally), private deployments only.
(1) Cross-device state: namespaced ids with a return time or slot string, newest server-stamped write wins; each page
render carries the snapshot, so another device's change shows by its next minute refresh, while a click shows at once
and is posted in the background. (2) Settings: the cookie stays, plus per-setting change times; each render merges the
cookie with the shared copy setting by setting, newer wins, and pushes this browser's newer ones up. Privacy mode and
the column split stay per device. Existing localStorage state and pre-sync cookies are moved over once.

**Reasoning** — Hiding has to be shared state because the source can't express it (Slack search has no unread filter
we're allowed to use, and "Make task" or "Wait a day" aren't states in Gmail or Slack at all). Riding on the render the
page already does every minute avoids a polling loop and a flash of rows that should be hidden. Per-setting times
avoid the classic bug of a stale device overwriting every setting with its old copy when it changes one.

**Alternatives considered** — Reading Slack's unread state per conversation (more Composio calls per render, and
still nothing for "Make task" or "Wait a day"). Server-only settings with no cookie (a flash of defaults and no
offline/demo fallback). Whole-object last-writer-wins for settings (a stale iPad would undo the laptop's changes).
Syncing privacy mode (turning it on for a screen share would blank the other device; routes read it from the cookie).

**Tradeoffs / open questions** — Settings stamps use each browser's clock, so two changes to the same setting within
a clock skew of each other may resolve the wrong way; rare for one person. Another device catches up on its next
refresh (up to a minute), not instantly. Event alerts, the focus timer and the Health journal stay per device; the
journal is a separate decision (BACKLOG B-22). Export/Import no longer carries hidden rows, since they're on the server.

## 2026-12-17 — A logo, and the name "Personal Dashboard"

**Problem / trigger** — The page had no identity of its own: no logo, a generic browser-tab
icon, and a name ("Morning Dashboard") left over from the original design file, though the page
now covers the whole day, work and school messages, and Health.

**Decision** — A mark called "Horizon tile": a rounded square holding a half-risen sun over a
horizon, with a short two-segment timeline beneath it. It sits with the wordmark "Personal
**Dashboard**" in a slim row above My day's top card, and is the tab icon (`src/app/icon.svg`).
The product name becomes "Personal Dashboard" in tab titles, the legal pages, the MCP consent
screen and the README.

**Reasoning** — Picked from six concepts on a design canvas (horizon, day arc, task ring, panels,
M monogram, sun clock), narrowed to Horizon and Panels, then to the framed Horizon. The sun and
timeline say "your day" without being tied to mornings; the tile frame keeps a recognizable shape
at 16px, where the open horizon thinned out. It's drawn from page tokens (ink, accent, the amber
marker), so light, Desert clay and dark each get a matching version from one drawing; the tab
icon follows the system's light/dark setting.

**Alternatives considered** — Panels (a grid of cards with a sun) read as "an app" but generic;
"Panels + sunrise" combined both but was busier at small sizes. A logo inside the top card was
rejected because the top card can switch to a classic layout and wears sky art behind it. Bringing
back the archived icon rail to host the logo was more chrome than the job needed.

**Tradeoffs / open questions** — The row adds about 40px above the top card on My day; nothing
actionable moves off a laptop's first screen. Health keeps its "← My day" title and shows no logo.
Code comments still name the original "Morning Dashboard v2" design file, which is history, not
branding.

## 2026-12-17 — Vercel builds main only

**Problem / trigger** — Round 2 hit Vercel's Hobby limit (100 deployments a day) twice. Every push to any pull
request branch built both projects (the private dashboard and the demo), and ten parallel sessions pushing 4–8
times each used all 100 in about eight hours: 80 of the last 100 were previews nobody opened, since every
session tests on its local dev server. The real merges then failed with "Deployment rate limited", so three
merged PRs sat undeployed.

**Decision** — `vercel.json` sets `git.deploymentEnabled` to `{ "**": false, "main": true }`, so only `main`
deploys, on both projects. Its `ignoreCommand` skips a `main` build when the commit changes nothing outside
`*.md`, `docs/`, `.github/` and `.claude/`. Session briefs also ask for few pushes and one PR per batch.

**Reasoning** — The checks that matter on a PR (never-send guard, lint, types, tests) already run in GitHub
Actions, which doesn't count against Vercel. Previews were the bulk of the spend and added nothing. Skipping
docs-only merges is free: run against recent history, it would have skipped #169, #172 and the Docker
workflow commit. Fewer previews is also a small privacy win: a preview of the private project runs with real
keys behind the same protection as production, and one fewer copy is one fewer thing to protect.

**Alternatives considered** — Paying for Pro (more deploys, but money for builds nobody looks at); turning
previews off in each project's settings (works, but invisible in the repo and easy to lose on a new project);
holding merges and deploying `main` once per batch (fewer production builds, but slower and manual; with
previews gone it isn't needed).

**Tradeoffs / open questions** — No preview URL on a PR; `vercel deploy` from a branch makes one when it's
wanted. The file is in the public repo, so self-hosted copies get the same behavior; their production branch
has to be called `main`. The owner also retired the public demo project, which halves every remaining build;
demo mode itself stays, since it's what a fresh self-hosted copy shows before it has keys. If Vercel's clone lacks the parent commit, `git diff` fails and the build runs, so the
skip can only fail toward building.

## 2026-12-16 — An off switch for single-key shortcuts (WCAG 2.1.4)

**Problem / trigger** — Research round 2 (R26). The page answers to bare letters in many places: J joins a
call, Q opens Quick Add, ? the shortcut list, ⇧P privacy mode, and letters in the day review, Clarify, Messages
and the task menu. WCAG 2.1.4 (Level A) asks that character-key shortcuts can be turned off or remapped. Speech
input users and anyone who brushes the keyboard can trigger them by accident, and ⇧P or Q firing from dictation
is a real surprise.

**Decision** — One setting, ⚙ General → Single-key shortcuts (`settings.singleKeys`, `?keys=off`, cookie, in
the quick menu). One shared switch in `lib/shortcuts.ts`: `SingleKeysSync` (mounted by `Footline`, so every
page) copies the setting in, and every listener that acts on a character key asks `characterKeyAllowed` first
(`plainKey` and `isHelpKey` already do, so the review and Messages inherit it). A character key is any printable
key without ⌘/Ctrl/Alt, so Shift+P and ? count. ⌘K, ⌘Z, Esc, Enter, Tab and the arrows in menus and panels keep
working. Hints that name letters (`hintLine`) say only the arrows while it's off, and the ? sheet (still on ⌘K)
says the keys are off.

**Reasoning** — Off rather than remap: remapping is a settings screen per key for a one-person dashboard, and
off is what 2.1.4's users usually want. One helper instead of a check per component, so a new listener can't
forget the rule's definition of a character key. The flag lives client-side because the listeners run there;
the cookie stays the source of truth like every other setting.

**Alternatives considered** — Requiring a modifier for everything (breaks the Todoist-style letters the owner
uses); off only for page-wide keys (focused-panel letters are exempt under 2.1.4, but speech input still hits
them, so the switch covers them too).

**Tradeoffs / open questions** — Default stays on: the owner relies on the letters. `aria-keyshortcuts` on a
few buttons still names the letter while it's off.

## 2026-12-16 — "Next up" becomes "Do next", ranked like get_focus

**Problem / trigger** — Research round 2 (R21). The prompt slot's task suggestion was called "Next up", the
same words the calendar uses for the next *event* (the readout, the Next up widget). Two meanings, one label.
It also needed to be clear that the page's pick and the MCP's `get_focus` (what Claude reads) agree.

**Decision** — The task suggestion is "Do next" (`DoNextPin`, `useDoNext`, `pickDoNext`, `doNextReason`). It
is the top of `rankTasks` (`lib/mcp/focus.ts`), the same ranking `get_focus` returns as `focusNext`, and a test
pins that the page, `get_today`'s `nextUp` and `focusNext[0]` name the same task. The calendar keeps "Next up"
for the next event. The MCP field stays `nextUp` so existing prompts and scheduled tasks don't break; its note
now says it's the page's Do next.

**Reasoning** — A verb says it's about action ("do this"), not time ("this is coming"), which is the
difference between the two labels. Sharing one ranking means Claude and the page never give different
answers to "what now?".

**Alternatives considered** — "Focus" (taken by the Focus timer); renaming the MCP field to `doNext` (cleaner,
but breaks callers for a word).

**Tradeoffs / open questions** — The MCP field and the UI label now differ in name.

## 2026-12-16 — Today's capacity line, from one shared duration rule

**Problem / trigger** — Round 1 shipped tomorrow's load in the night review, but nothing said whether
*today* fits: a full Today list next to a full calendar looked the same as a light one. Research round 2
(R3) also found the "a task with no duration counts as 30 min" rule defined three times (`plan.ts`,
`deadline-risk.ts`, `mcp/focus.ts`), agreeing today but free to drift. This reverses the earlier "Decided
against" note in BACKLOG (it argued the value was in placing tasks; the owner doesn't time-block, so placing
isn't on offer, and a plain comparison is the nudge that's left).

**Decision** — `lib/task-minutes.ts` holds `DEFAULT_TASK_MINUTES`, `taskMinutes` and `hasEstimate`; every
place that turns tasks into time imports it. Pure `capacityLine(agenda, tasks, nowHour, windDown)` in
`lib/capacity.ts` writes one line, e.g. "1h 30m free before wind-down · ~2h 30m planned, 5 without a
duration". Free time is `freeSpans` from now to `settings.windDown` (so free events, unanswered invites and
all-day events hold no time, like everywhere else). Planned is today's open tasks as the card lists them,
late ones included, minus any already blocked on the calendar (their time is already busy). It sits as a
faint second line in the task card's footer (`.tasks__capacity`, `--ink-faint`), only when both tasks and
calendar are live, and is gone from wind-down on.

**Reasoning** — A footer line, not a banner: another session is collapsing the prompts above the calendar
into one slot, and this informs rather than asks. "~" and the count of tasks without a duration say how much
of the number is a guess, which is the planning fallacy's whole point. No color for "over": the line
compares, it doesn't judge, and the owner prefers nudges to alarms.

**Alternatives considered** — A bar or gauge (more visual weight than the information deserves); a warning
color when planned > free (reads as an alarm); suggesting which tasks to drop or where to put them (that's
time-blocking); counting tasks already on the calendar (double-counts their time).

**Tradeoffs / open questions** — The number is only as good as the durations; most tasks have none, so it
is mostly "count × 30 min". Gaps under a few minutes still count as free, matching deadlines-at-risk's
`freeMinutesByDay`. Shown in privacy mode too (it carries no names).

## 2026-12-16 — One prompt slot above the calendar (research round 2, #1)

**Problem / trigger** — Round 2's researchers counted four to seven prompts competing for the first screen:
`SourceNotice`, `SinceLastLook`, the day and weekly review banners above the messages bar, then the resume note,
the "Next up" pin and the Overdue group inside the task card, plus the overdue chip in its header. Each was
reasonable alone; together they pushed the calendar and the first task rows down, against "nothing decorative may
push actionable content off the first screen". Overdue was said three times (chip, morning banner, group).

**Decision** — One slot above the messages bar (`PromptSlot.tsx`) shows one prompt; the others wait behind a quiet
"n more" pill beside it that opens them in place. The pure `pickPrompt()` (`lib/prompt-slot.ts`) takes which prompts
have something to say and returns the winner, in this order:

1. **Broken source** (`SourceNotice`, incl. Google's sign-in ending): something on the page is wrong or about to be.
2. **Resume note** ("Where did you leave it?"): only ever asked right after the user's own click (stopping Focus, or
   the task menu), so it answers that click.
3. **Day review due**, then 4. **weekly review due**: a decision the user owes the day.
5. **No one thing picked**: "Next up" suggests one (moved out of the task card into the slot; a picked one thing
   stays in the card, since it's part of the list, not a prompt).
6. **Since you last looked**: informational, and dismissible.

R2 folds in: while the task card's Overdue group shows, the header's `OverdueChip` and the morning review banner
("3 tasks are overdue") stand down, so overdue is said once, in the group, whose "One by one" opens the same review.
They still show when Focused view hides every late row.

**Reasoning** — A ladder makes the pile-up a rule rather than a judgment each new feature has to make, and keeps the
first screen's height predictable. The source notice leads because a failure explains everything below it and must
never hide behind "n more" (the report's main risk). Each prompt became a hook ("do I have something?") plus a plain
view, so state like the since-last-look snapshot and the weekly review's ⌘K listener keeps running while another
prompt wins.

**Alternatives considered** — The report's order put the resume note fourth, after the review and Next up. Next up is
present almost all day, so the note would nearly always open collapsed behind "n more" just after the user asked
for it (stopping Focus); it moved up to second. Showing the source notice *beside* a winner (two items) was weighed and
dropped: it breaks the one-prompt rule, and sources are first anyway. Hiding the losers outright (no "n more") would
lose the weekly review on a day with a broken source.

**Tradeoffs / open questions** — A long-lived broken optional source (say Hevy) keeps the review behind "n more" until
it's fixed or switched off in Connections. The slot sits above the messages bar, where the banners already were,
not directly above the calendar. R56's above-the-fold check (calendar and first task rows on screen at laptop and
phone sizes) needs a browser test runner; the repo has no Playwright, so it was left out rather than adding a
framework for one test (BACKLOG).

## 2026-12-16 — Reschedule all holds stuck tasks back, and moves the rest in one batch

**Problem / trigger** — The overdue group's "Reschedule all to today" moved every late task, including ones
already pushed three or more times. That undid the point of deferral counts: round 1's spec said a bulk move
skips stuck tasks and says how many it held back, and the night review's "move the rest" already did, but the
overdue button didn't. It also sent one PATCH per task in sequence and stopped at the first failure.

**Decision**
- Reschedule all moves only tasks below `STUCK_AT`. The held-back ones stay in the overdue group under
  "Decide these · moved 3+ times, so Reschedule leaves them", each with Break down (opens the task menu, which
  already leads with Break it down / Write the first step for stuck tasks), Someday (the same `somedayChange`
  as the menu and Day review) and Do now (today, one PATCH with undo). The button says how many it will move
  ("Reschedule 4 to today") when some are held, and the toast says "· 2 held back to decide".
- The move is one Todoist Sync request of `item_update` commands through `POST /api/tasks/reschedule`. Todoist
  answers per command, so each task is reported as moved or not; a partial batch says "Moved 3 of 5" and the rest
  stay overdue. Each landed move is counted in the deferral store exactly like a single PATCH. Undo is the same
  batch in reverse, each task back to the day the server says it was on. The night review's "move the rest"
  uses the same path.
- A small ▾ beside the button offers Tomorrow / This weekend / Next week / a picked day (the task menu's
  `quickDates`), since "today" is often the wrong answer for a backlog.

**Reasoning** — Sending a task back to today for the fourth time is the loop the counts were built to break;
a deliberate decision beats a blanket move (fresh-start research favors a reset over another push). Holding
back rather than refusing keeps the one-click clear-out for the ordinary case. One batch is faster, can't leave
a half-moved list because one call failed mid-loop, and makes undo symmetric.

**Alternatives considered** — A confirm dialog listing stuck tasks before moving (an extra step every morning,
and confirms train people to click through). Moving everything but tagging stuck ones (no decision forced).
Running the per-task PATCHes in parallel (still N calls, N chances to fail, and racing writes to the deferral
file store). A full date-picker popover for the ▾ (the shortcuts plus a native date input cover it).

**Tradeoffs / open questions** — Sync's `due.string` is stored as sent, so the batch names one-off dates itself
("Dec 17 3:00 PM"); zoned times are left for Todoist to name, as a single move does. "Decide these" adds a few
lines to the card when stuck tasks are overdue; that's the point, but it competes with the one-prompt-slot work.

## 2026-12-16 — Safe to adopt: no owner name, CI, a changelog, a version you can see

**Problem.** The repo is public and has a release image, but a self-hoster's Claude was told it served
"Alex's morning dashboard" (the MCP instructions and the `get_messages` description), nothing checked pull
requests (only the release workflow existed, so a contributor could weaken the never-send check unnoticed),
and there was no changelog or visible version, so an upgrade was guesswork.

**Decision.**
- The MCP text says "the user". Test fixtures that used the owner's first name use invented names.
- `.github/workflows/ci.yml` runs on every pull request and push to `main`: `npm ci`, the never-send check
  as its own step, ESLint, `next typegen` + `tsc --noEmit`, `npm test`. No secrets, no deploy.
- `CHANGELOG.md` (Keep a Changelog) from v0.1.0; Settings → About & advanced shows `v<package.json version>`
  before the commit (`lib/app-version.ts`, imported from server code only so package.json stays out of the
  browser bundle). `SECURITY.md` points to GitHub's private advisory form; issue forms for bugs and ideas, with
  blank issues off.

**Reasoning.** Claude already knows who it's talking to, so a name in the server's instructions adds nothing,
and a `DASHBOARD_OWNER_NAME` env would be one more thing to set for no gain (`DASHBOARD_USER_NAME` already names
the greeting). The never-send check runs before lint and build locally, but only CI makes it hold for someone
else's pull request. The version comes from package.json because that's what release tags and image tags follow.

**Alternatives considered.** An update check against GitHub releases: left out; it would be the dashboard's
first call home, and the changelog plus image tags say what's new without it. A build matrix (several Node
versions): the Dockerfile pins Node 24, so CI uses 24 only.

**Tradeoffs / open questions.** The version only moves when someone bumps package.json before tagging
(SETUP's release steps now say so). CI doesn't run `next build`; the Vercel preview covers that.

## 2026-12-16 — Messages: People above Updates, with counts (R39)

**Problem.** Messages shows every inbox conversation, newest first, by rule: nothing is curated away. With
work and school taking their whole inbox, the few rows from people sat between receipts, digests and bot
posts. All four email reviewers in research round 2 asked for the same thing; round 1's C32 never shipped.

**Decision.** One pure `classifyMessage(headers, labels, source)` (`lib/message-class.ts`) sorts each row into
**People** or **Updates**, and the open Messages card lists People first, then Updates, each under a quiet
heading with its count ("PEOPLE 4", "UPDATES 2"). Inside a group the order is unchanged (newest first, Back
from Later leading). The personal reply queue (`ReplyQueue`, shown when Composio isn't set up) groups the same
way. Signals: Gmail's Updates/Forums/Promotions/Social categories; automated senders (no-reply,
notifications, mailer-daemon, "[bot]"); an RFC 2369 `List-Unsubscribe` or `Precedence: bulk|list` header,
unless Gmail marked the message Important; Slack bots (`bot_id`, `bot_message`, Slackbot). Anything else or
unclear is People.

**Reasoning.**
- A grouping, not a filter: every row still shows, in one group or the other, which keeps the "never curate
  rows away" rule. HEY's people/bulk split is the product precedent; the list header is the standard signal.
- Ambiguous → People: a person's mail lost among newsletters costs more than a newsletter among people.
- No new reads. The personal inbox already asked Gmail for `List-Unsubscribe` and `Precedence` (for the
  triage `bulk` flag). Composio's fast inbox fetch (`verbose: false`) carries labels and sender but no headers;
  asking for headers there means the verbose answer for 50 messages, which risks Composio's `data_preview`
  (an error). Labels and sender are enough for work/school, where Gmail's categories do most of the work.
- Headings show only when an Updates group exists, so an all-people list looks as before.

**Alternatives considered.** Folding Updates shut by default (one click away, but it hides mail and breaks
the rule); reusing the `bulk` flag (it's tuned for skipping AI triage, e.g. it lets Important override
categories, and changing it would change triage); a count in the collapsed bar (the bar already carries a chip
per channel and Waiting on; the open card is where the split helps).

**Tradeoffs / open questions.** Gmail's Important mark is noisy, so some list mail stays with People; Slack's
search matches may not always carry `bot_id`, and then a bot reads as People. Sets up R40 (archive all of
Updates in one go), which comes later. The MCP's `get_messages` doesn't report the group yet.

## 2026-12-16 — Docs pass: CLAUDE.md keeps rules, the history moves here

**Problem.** About twenty pull requests landed in one afternoon from parallel sessions, each adding its own
`CLAUDE.md` notes and log entries. `CLAUDE.md` had grown past 800 lines of mixed rules and history, with
duplicates (attention strip vs. Messages, task menu vs. client components, card opacity twice) and stale
claims (a `trashMessage` helper and trash route that no longer exist, positional calendar ids, the
`SettingsPanel` writing the cookie). `docs/REFERENCE.md` still described the icon rail, the Plan card, a
curated "Needs a reply" and a Glass default. This log's template code fence had swallowed the day's entries,
and several entries sat out of date order.

**Decision.**
- `CLAUDE.md` holds only current rules and invariants, grouped by area (guardrails, data flow, settings,
  connections, hosting, pages, visual system, calendar, messages, tasks, Clarify, AI, MCP, privacy, health).
  Every rule survived; dates and "why" stories live here.
- `docs/REFERENCE.md` gets a full endpoints table (method, purpose, guards), an environment-variable table,
  every MCP tool, and a **settings table generated from `lib/settings-registry.ts`** (`npm run docs:settings`;
  `settings-table.test.ts` fails while it's stale, so it can't drift again).
- New `CONTRIBUTING.md`; `docs/SETUP.md` gains "Enter keys in the app" and "Keep your copy up to date";
  `docs/PRIVACY.md` and the in-app privacy page now cover Notion writes, task-style profiles, the MCP and its
  call log, synced Later snoozes, calendar links, deferral counts, Today's one thing and the login cookie.
- This log is back in strict date order, newest first, with owner-identifying names replaced by "the owner"
  and generic phrases.

**History moved out of CLAUDE.md (for the record).**
- *Archived components.* The horizontal **day arc** (`DayArc`, `.dayarc*`: overlap cascade
  `.arc__event--stacked`, narrow labels `.arc__event--tight` via `placeSideLabel()`, the "Expand" zoom
  `.dayarc--expanded` with `expandedHourPx()` and `useDragPan`, free-gap labels, red conflict marks; its
  task-due ticks were removed earlier) gave way to `DayCalendar` on 2026-10-28. The **Plan card** (`PlanCard`:
  countdown ring, open gaps filled by `buildPlan()` in `lib/plan.ts`, Block/Unblock, hidden after wind-down)
  had replaced the reference's agenda card and is no longer rendered. **`EmailList`** ("Needs a reply", with
  Trash and Move) gave way to the reply queue; its trash route and `trashMessage` went when email became
  archive-only (2026-12-11). The **icon rail** `DashboardNav` was archived on 2026-12-15.
- *Experiments that settled.* Theme "timed" (Daylight) began as a 2026-10-29 experiment; it stays a choice and
  the default is System (2026-12-16). The calendar's "Focus 25" button went on 2026-11-07; the calendar legend
  on 2026-11-01.
- *Incidents behind rules.* Google invalidated a token early on 2026-09-30 (why `googleFetch` refreshes on any
  401); Gmail's "slow down" 403 once read as rejected credentials (2026-12-11, why reads queue behind a
  limiter); event ids were once positional (`calendarIndex`) and broke when calendars came back in another
  order (why ids carry the real calendar id).

**Reasoning.** Agents read `CLAUDE.md` on every session, so stale or duplicated lines cost every session and
mislead. A rule file that reads as the current system is shorter and safer; the log already exists for the
story. Generating the settings table removes the most drift-prone doc by construction.

**Alternatives.** Splitting `CLAUDE.md` into per-area files loaded on demand (more places to forget to
update); generating the endpoints and env tables too (their purposes and guards need words a script can't
write, so they stay hand-kept, with a rule in `CLAUDE.md` and `CONTRIBUTING.md`).

**Tradeoffs.** The rewrite is large; a missed rule would be silent. Every name it cites was checked against
the code with grep, and nothing in the code changed.

## 2026-12-16 — Connect Google only behind a sign-in; an optional built-in login (C55, C56)

**Problem.** Going public means strangers deploy this, usually on Vercel, and the only thing between the internet and their calendar and inbox was a setup step they could skip. Vercel's Standard Protection leaves the production and custom domains open, so even people who "turned protection on" could be exposed. And self-hosters off Vercel had no login at all.

**Decision.**
- **Check, then connect (C55).** On a hosted address (Vercel, or a Host in `ALLOWED_HOSTS`), `/api/auth/google` and Settings → Connections ask the production and current addresses for `/api/protection/ping` with no cookies. 401/403 or a redirect elsewhere is "protected"; the dashboard's own answer is "open"; anything else is "couldn't verify". Only "protected" unlocks Connect Google. Open or unclear shows a red banner with the address, a link to SETUP.md §2 and Check again. Clear answers are kept 10 minutes; unclear ones never are.
- **Optional built-in login (C56).** `DASHBOARD_PASSWORD_HASH` (scrypt, from `npm run login:hash`) or `DASHBOARD_PASSWORD`, plus `DASHBOARD_SESSION_SECRET`, turn on a gate in `src/proxy.ts`: every page and API route needs a signed, httpOnly, Secure, SameSite=Lax session cookie (30 days), except `/login`, `/api/login*` and the MCP endpoints, which keep their own bearer/OAuth guards. Login posts a plain form, passes `rejectCrossSite`, compares in constant time, and allows 5 failures per address and 50 overall per 15 minutes. Sign out is in About & advanced.
- **Proxy auth.** `DASHBOARD_TRUST_PROXY_HEADER` names the header Cloudflare Access, Tailscale Serve or authentik adds. Headers a browser or Vercel can set themselves (`cookie`, `x-forwarded-*`, `authorization`, …) are refused as names.
- **Fail closed.** A short password, malformed hash, missing secret, both password forms, or a `NEXT_PUBLIC_DASHBOARD_PASSWORD*` makes the proxy answer every request 503 with which setting to fix, never open.
- **Escape hatch.** `DASHBOARD_ALLOW_PUBLIC=true` skips the check, documented as dangerous, with a red banner while it's on.

**Reasoning.** A one-time checklist item can't tell Standard from full protection; the server can, by asking itself the way a stranger would. "Couldn't verify" blocks too, because the failure it guards against (a public inbox) can't be undone. The login is the cheapest gate that works on any host; a proxy header is cheaper still for people already behind Access or Tailscale.

**Alternatives.** OIDC sign-in (more code and secrets for a solo maintainer; proxies already provide it). Probing only once at deploy time (domains get added later). Blocking the whole dashboard when unprotected (would break the keyless public demo, which has nothing to protect; it has no Google keys, so it never runs the check).

**Tradeoffs.** The probe costs one request per address per 10 minutes on the Connections page. A host that can't reach its own address reads "couldn't verify" until the override or a login is set. The rate limit is per server instance. The proxy header trusts that the proxy is the only way in, which the docs spell out. The owner's private deployment needs nothing new: Vercel Authentication answers the probe with a sign-in.

## 2026-12-16 — Get started runs fastest first; a calendar link gives a read-only calendar in 2 minutes

**Problem.** A newcomer's first half hour went into the Google step: a Cloud project, a consent screen, test users,
credentials and an "unverified app" warning, all before any of their own day showed up. The Get started checklist
and SETUP.md put that step second, with no idea of how long anything takes, so the slowest step blocked the quick
ones and some people would stop there. And without Google there was no calendar at all, even for Apple and Outlook
users who could never use the Google path anyway.

**Decision.** Two parts (research candidates C61 and C58).
- *Fastest first, with times.* The checklist and SETUP.md now run Redis (hosted only, 3 min), Weather (1 min),
  Todoist (2 min), Calendar link (2 min), then Google (~15 min, marked Optional). Each row shows its time; the
  count ("3 of 4 done") and the strip's disappearance only consider required steps. "Add your calendar" is done
  by either a working calendar link or a connected Google, so an owner with Google never sees a nag about links.
- *A read-only calendar link.* `ICAL_URLS` takes secret iCal addresses (Google, iCloud, Outlook). A small reader
  (`lib/ical/parse.ts`) turns VEVENTs into Google-shaped events, expanding common RRULEs only over today and the
  week, honouring time zones (IANA, Outlook's Windows names, floating), EXDATE and moved/cancelled occurrences.
  They join the agenda, banners and week strip through `mergeAgendas` with no `id`, so they're read-only like
  Composio's calendars, and Google's editable copy of the same meeting wins. With only links the card is live
  but takes no drops or edits (`calendarWritable`). It's its own Connections row ("Calendar link"), switchable,
  and each link fails on its own as a `SourceIssue` labelled by position, never by address.

**Reasoning.** Time to value decides whether someone gets past setup: two minutes to see your own calendar beats
thirty, and doing the quick steps first gives early progress (endowed progress) before the long one. Honest times
set expectations so the Google step reads as a choice, not a wall. Reusing the Google event shape means every
existing view (conflicts, free gaps, next-up, week strip) works on link events with no new code paths.

**Alternatives.** A maintained iCal library (node-ical, ical.js): larger, pulls in RRULE/moment-style dependencies,
and mostly server-only quirks to wrap anyway; the subset feeds actually use is small and now fully tested here.
Entering the link in Settings (sealed like other keys): useful later, but the address is a password and the env
route keeps it off the page entirely for now. Ignoring links once Google is connected: the merge already de-dupes,
and someone may add a calendar Google can't see (an Outlook one), so both stay on.

**Tradeoffs.** Link events can't be edited, dragged onto or answered; that's what Google is for, and the guide
says so. Feeds can lag (Google updates its iCal export every few hours) and the server keeps each for 5 minutes.
Rare RRULE parts (HOURLY, RDATE, BYWEEKNO) fall back to the first occurrence. The address in the environment is a
secret the owner must protect; the guide tells them how to reset it.

## 2026-12-16 — Moved 3×, tomorrow's load, and a day that actually closes

**Problem / trigger** — The Day review made rescheduling too easy: "Tomorrow" was always the big button and
"Move the remaining N to tomorrow" swept everything forward, so the same tasks rolled over night after night
with nothing ever deciding them. Moving tasks into tomorrow also happened blind: nothing said tomorrow was
already full. And finishing the night review changed nothing: the task card and its review banner were still
there, asking for more, until midnight.

**Decision** —
- **Deferral count (C1).** The dashboard counts its own moves to a later day (task menu, Day review, Clarify,
  MCP; all go through `applyTaskEdit`), one per task, in a key-only store like "It's fine" (Redis
  `dashboard:deferrals` or `.data/deferrals.json`: task ids, counts and the day of the last move, 60 days).
  A move back to an earlier day (an undo, or pulling a task forward) takes one off. From three moves the row
  shows a quiet "moved 3×" and both the Day review and the task menu lead with a decision instead of a date:
  Break it down (Task Assist's subtasks), Write the first step (a subtask), Someday (a Someday project, else a
  someday label, else just no date), or Delete (with its confirm). The dates stay, one row down, as "Or move
  it". The bulk "move the rest" skips stuck tasks and says how many it kept back. Every write is a click on the
  normal task routes, with undo (added subtasks are deleted again).
- **Tomorrow's load (C6).** In the night review, one line above the choices: "Tomorrow 4h booked · 7 tasks
  (3 tonight) · about 7½h in all", from the week strip's tomorrow plus what this review moved there. Past the
  week strip's own heavy rule (6h of booked time plus 30 min per task) it says "already a full day", and
  Next week becomes the main button instead of Tomorrow.
- **Day closed (C4).** Deciding every task in the night review closes the day ("Close the day anyway" when
  some were skipped). Until morning (⚙ day start) the task card shows only "Day closed", how many open tasks
  can wait, Tomorrow at a glance and "Reopen today" (with undo), and the review banner stays away. It's kept
  per browser (localStorage `dashboard_day_closed`, the evening's date).

**Reasoning** — An unfinished goal keeps nagging until there's a specific plan for it (Masicampo &
Baumeister 2011); a fourth "tomorrow" isn't one, a first step is. Sunsama and Amazing Marvin both count
rollovers for the same reason. The load line only appears at the moment a task is being put on tomorrow, which
is where it can change a decision; a passive capacity line was already dropped from the backlog. Closing the
day is about detachment: once the evening's decisions are made, the page should stop asking.

**Alternatives considered** — Todoist's activity log for the count (it depends on the plan and would cost a
read per task on every render); counting in localStorage (laptop and iPad would disagree); making stuck tasks
undeletable from "Tomorrow" (a block, not a nudge); collapsing messages, Waiting on and alerts while the day is
closed (the research's fuller C4: more state across many components, and the risk of hiding something
urgent; the task card is where the evening's guilt lives).

**Tradeoffs** — Only moves made through the dashboard count; rescheduling in the Todoist app doesn't. A
task broken down in the review still counts its old moves, so it stays "moved 4×" until it's done or parked:
the count is history, not a judgment. The closed state is per browser, so the iPad doesn't know the laptop
closed the day.

## 2026-12-16 — Docker and versioned images; a Deploy button that sets up storage

**Problem.** Self-hosters expect a Compose file (Homepage, Glance and Homarr all lead with one), and the repo had no Dockerfile, so "your own server" meant installing Node and running `next build` by hand. On Vercel, the Deploy button gave the demo but left Redis (step 3) as a separate trip through the dashboard, and a deployment without it can't keep a Google sign-in.

**Decision.**
- A multi-stage `Dockerfile` builds Next's standalone server and runs it as the unprivileged `node` user, with `/app/.data` as a volume (the file stores already live under `process.cwd()/.data`). `docker-compose.yml` reads `.env.local` at start-up, publishes the port on `127.0.0.1` only, and has an optional `redis` profile (Redis plus serverless-redis-http, because the app speaks Upstash's REST API).
- Standalone output is switched on only by `DASHBOARD_STANDALONE=true`, which the Dockerfile sets, so the Vercel builds of the private and demo projects are byte-for-byte what they were.
- `.github/workflows/release-image.yml` pushes an amd64 + arm64 image to GHCR on `v*.*.*` tags only; pull requests and main don't build images. Cutting a release is documented in SETUP.md, not automated. (It landed separately in #169, once the `workflow` token scope was granted; `v0.1.0` was the first release.)
- The Deploy button now asks for one non-secret setting (`DASHBOARD_TIMEZONE`, defaulted) with a description and a link to the guide, and provisions Upstash for Redis through Vercel's documented `stores` parameter (`integrationSlug: upstash`, `productSlug: upstash-kv`).

**Reasoning.** No secret goes into an image or a URL: keys are runtime env only, and `.dockerignore` excludes `.env*` and `.data`. The button deliberately prompts for no keys, because a fresh deployment isn't protected yet and the guide's rule is "lock it before you connect it". Binding to localhost by default mirrors the dashboard's own Host check: opening it to a network is a conscious step, documented next to SETUP §2.

**Alternatives.** Always `output: "standalone"` (simpler, but changes the Vercel build for no gain there). Prompting for Todoist and Google keys in the button (faster, but secrets on an unprotected URL). A plain Redis container alone (the app's Upstash client can't talk to it). Publishing an image on every main push (more registry churn and no notion of "what changed"; tags give self-hosters something to pin).

**Found on the way.** Two route files exported cookie names, which only route handlers may do; Turbopack's build never checked it, webpack's does. They moved to `lib/oauth-cookies.ts`. The lockfile was missing two optional wasm entries that a clean Linux `npm ci` insists on; `npm install --package-lock-only` added them without changing any resolved version. The image uses Node 24 (npm 11, matching how the lockfile is written).

**Tradeoffs.** `NEXT_PUBLIC_` Health preferences are baked in at build time, so people who use them build the image themselves. Vercel's `env` parameter only makes required variables, so the button can't offer optional ones. A GHCR package starts private; the maintainer flips it public once.

## 2026-12-16 — Weekly review: a thin, four-step pass on Friday afternoon

**Problem / trigger** — The day review closes one day at a time, and Clarify empties the Inbox, but nothing steps
back to the week: what actually got done, what has been slipping, and whether next week is already overloaded.
The research sweep (candidate C3, GTD's weekly review, Sunsama and Akiflow's weekly rituals) ranked it worth a
*thin* version, warning that weekly rituals often go unused.

**Decision** —
- A weekly review takes over the task card like the day review: four short steps, each skippable, with tabs to
  jump between them. (1) **Done**: tasks completed since Monday, read-only from Todoist, grouped by project.
  (2) **Slipped**: overdue tasks, oldest first, each with Tomorrow / Next week (next Monday) / Pick a day /
  Someday / Delete. (3) **Week ahead**: booked hours and tasks per day from the week strip, heavy days flagged.
  (4) **Inbox**: the Clarify count with "Open Clarify".
- **When:** a quiet banner (the day review's `.review-prompt`, accent bar) on **Friday from 3pm through the
  weekend** by default, or Sunday from 3pm, or off (⚙ General → Weekly review, `?weekly=`). "Later" or
  finishing hides it until next week (localStorage). ⌘K "Weekly review" opens it any day; `?review=week` too.
- Every write is the existing task routes with undo (delete keeps its inline confirm, like the day review). It
  suggests only: a heavy day gets a line suggesting a task move, never a calendar block.

**Reasoning** — Friday afternoon is when the week's work is mostly in and next week can still be shaped before it
starts; keeping the banner up through the weekend means a busy Friday doesn't lose it. Sunday suits people who
plan before the week starts, so it's the one alternative. Reusing the week strip, the overdue list and the Clarify
count means one extra read (completed tasks), made only when the review opens, never on page render.

**Alternatives considered** — Chaining Waiting on, stale undated tasks, Someday aging, project next actions and
weekly objectives (the research write-up's full GTD version): more steps than a ritual that's often skipped will
survive, so they're deferred. A Sunday default (planning-first people) vs. Friday (closing-first); a separate page
instead of the task card (loses the calendar beside it).

**Tradeoffs** — "Repeatedly deferred" isn't marked yet: deferral counts come from a parallel change
(`lib/deferrals.ts`) and join the Slipped step once it lands. "Week ahead" is the next six days from the strip,
so on Friday it covers the weekend plus Monday–Thursday, not a calendar week. The prompt state is per browser.

## 2026-12-16 — A ready-to-resume note, and "N done today" opening the night review

**Problem.** Stopping a Focus session or walking away from a task mid-way loses the thought of what came next; coming back means rebuilding it (Leroy & Glomb 2018: a one-line ready-to-resume plan cuts attention residue). Separately, the night review opened with what was left over, so a good day still began with a list of failures, and nothing on the page said what had been finished.

**Decision.**
- *Resume note (C2).* Stopping or dismissing a Focus session started from a task, or the task menu's "Where I left off…", puts one optional line at the top of the task card: "Where did you leave X?". Save writes it as the first line of the task's Todoist description, behind a `↪ Next: ` marker (`lib/resume-note.ts`), through the normal `PATCH /api/tasks/[id]`, with Undo (the old description back). Skip or Esc writes nothing. The row shows the line under the name until the task is done.
- *Done today (C9).* One read of Todoist's completed tasks for the viewer's day (`getDoneToday`, fail-soft). The task card's footer shows a faint "N done today" that expands to a read-only list with times; nothing when it's zero. The night review opens with "Today in review" (count and the first five), which steps aside after the first decision; its end adds "N done today in all".

**Why the description, not a comment.** A comment would need a new comments read on every load to show the line on the row; the description already arrives with each task, already has a validated write route and undo, and shows in Todoist itself. The marker keeps it distinct from the person's own notes, and saving replaces the old line instead of stacking.

**Alternatives.** Local storage only (the research's first idea): no sync between devices, so the phone wouldn't know what the laptop left. A prompt at every exit point (opening a message, moving a task in review): judged nagging; Focus stop plus the menu is the smallest useful start. Reopen in the done list: left out to keep it read-only.

**Tradeoffs.** The note is visible to anyone who sees the Todoist task, and editing the description in Todoist can remove it (that's fine: it's the person's text). Privacy mode hides both (descriptions and done names are redacted; the count stays). No "resume cue" after a meeting or absence yet.

## 2026-12-16 — Today's one thing: a picked Highlight, and an explained "Next up" without one

**Problem / trigger** — The task card listed everything due today with nothing saying where to start, and the day
note quietly chose its own task (the first P1). The Day review cleared the list but ended without a direction for
the next day. Research (Make Time's daily Highlight; Sunsama and Akiflow open planning with the day's focus;
Amershi et al.: make clear why the system did what it did) pointed at one chosen focus plus a visible reason
whenever the page picks for you.

**Decision** —
- The Day review's last screen asks "What's tomorrow's one thing?" (night) or "today's" (morning) and offers up to
  five tasks: in the morning today's open tasks ranked by `rankTasks`; at night what was just moved to tomorrow, then
  tomorrow's own tasks by priority. One click picks; "Change" and "None" follow. It's one question, never a step.
- The pick is stored server-side per date (`POST /api/highlight`, Redis or `.data/`, three days), so the phone and
  the laptop agree. Only the task id and name are kept, nothing is written to Todoist, and every change has Undo.
- It's pinned above the task list ("Today's one thing", an accent bar), the day note names it ("focus on your one
  thing, **X**", the AI note is told to as well), and MCP `get_today` returns it. The task menu has "Make it today's
  one thing" / "Clear today's one thing".
- With no pick, the pin is a rule-based "Next up": the top of `rankTasks` with its reason, e.g. "Overdue 2 days" or
  "Deadline today · fits the 45-min gap". After wind-down it's gone, like the day note's work suggestions.

**Reasoning** — A single chosen task is a sharper first screen than a sorted list, and it's a nudge, not a time
block (the owner dislikes blocks): the gap is named, never booked. Showing the rule's reason makes the automatic
pick checkable. Server storage costs one small key but removes the "different answer on the iPad" problem that a
browser-only pick would have.

**Alternatives** — localStorage per browser (simpler, but devices disagree); booking the Highlight as a calendar
block (rejected: no time-blocking); letting the AI choose the Next up (rejected: not explainable, and it must work
without a model); asking "did it happen?" at the next review (left for the Day closed work, to keep one prompt).

**Tradeoffs** — A pick that leaves today's list (done or moved) still shows, greyed, as "Not on today's list: done
or moved" with Clear, because the page can't tell which. Gaps over three hours aren't named ("fits the 6h 58m gap"
read as noise). The pin repeats a row that's also in the list; it's a pointer, not a second copy to act on.

## 2026-12-16 — Messages: Later that says when, "Add task and archive", and no one-click AI archive for people

**Problem / trigger** — Three gaps from the research sweep (C28, C31, C72), all on a Messages row:
- **Later lied a little.** The toast said "tomorrow" but meant 24 hours from now, and the snooze lived in one
  browser, so the laptop hid a message the iPad still showed.
- **"Make task" left the email live.** The task went to Todoist but the conversation stayed in the inbox, so it
  was handled twice, on every device.
- **AI archive was one click away for real people.** The reply queue's suggestion button could clear a
  colleague's email on the model's say-so.

**Decision** —
- **Later is a split button.** One click still puts it off, now until *tomorrow morning* (the day's start);
  the caret offers This afternoon (1pm, before noon only), Tonight (7pm, before 5pm only), Tomorrow morning
  and Next week (Monday at the day's start), each showing the real time it comes back. The toast says it:
  "Back tomorrow at 7:00am: Sam Lee", replacing both "Hidden until tomorrow" and "Hidden for 24 hours".
- **Snoozes are kept server-side**, keys and times only (`dashboard:later` in Redis, or `.data/later.json`),
  through `GET|POST /api/messages/later` (cross-site refused, ids and times validated, 9 days at most). The
  browser keeps a copy so the row hides at once and the demo still works; it syncs on load, on focus and every
  two minutes. Nothing touches Gmail or Slack.
- **It comes back marked.** When the time comes (on time, without a reload) the row returns to the top of the
  list with a "Back from Later" tag, kept two days or until it's dealt with.
- **"Add task and archive"** is the task form's main button on email rows, with "Add task only" beside it. The
  task's description links back to the email. Then the whole conversation is archived through the existing
  archive route (personal or Composio), with Undo for the archive. Slack rows keep "Add to Todoist".
- **AI never offers one-click archive for mail from a person** (`lib/triage-safety.ts`). The suggestion still
  shows, with "From a person, so it's your call"; the row's own Archive button does it. Bulk mail, lists and
  no-reply, notification or bot senders keep the one click. When unsure, a sender counts as a person.

**Reasoning** — A snooze is a promise about time, so it should name the time (Gmail, Superhuman and Spark all
do) and keep it on every device. The one-click default keeps Later as fast as before; the picker is only for
when tomorrow morning is wrong. Turning an email into a task is a handoff (Bellotti et al., "Taking Email to
Task", CHI 2003): once the task exists, the email has done its job. Cognitive-forcing research (Buçinca et al.
2021) says the costly mistakes come from accepting an AI suggestion without looking; clearing a person's
email is where that costs most, and the cheapest fix is to remove the shortcut, not the suggestion.

**Alternatives considered** — Keeping 24 hours and only fixing the toast (still drifts across devices);
"After my next meeting" and "Before my next meeting with this sender" presets (need calendar matching; left
for later); a "Snoozed (n)" view (deferred to the backlog); a confirm dialog on AI archive (one more click
people learn to dismiss); a setting to turn the safety off (not asked for; the row's button already exists).
The task brief called the AI action "Trash", but email is archived, never deleted here (2026-12-11), so the
guard applies to archive.

**Tradeoffs** — A Later on a device that can't reach the server stays on that device. "Back from Later" rows
jump to the top, out of newest-first order, on purpose. Almost all AI-triaged mail is from people (bulk mail
isn't triaged), so the reply queue's one-click archive now shows mostly for automated senders.

## 2026-12-16 — Overdue tasks get their own group; the tab title becomes a glance

**Problem.** Late tasks were mixed into the P1→P4 list, so a three-day-old P4 sat below today's P1s and was easy to keep ignoring, and clearing several meant one menu per task. Separately, the dashboard lives in a pinned tab all day, but its tab said only "Morning Dashboard": you had to switch to it to learn the next meeting was in ten minutes.

**Decision.**
- **Overdue group (C12).** Late tasks fold into one "Overdue N" group above today's, oldest first (ties keep the P1→P4 order), like Todoist's Today view. It's open by default and its folded state is remembered per browser (localStorage `dashboard_overdue_open`); anything unreadable counts as open so late tasks never hide by accident. The header has "Reschedule all to today": one PATCH `date` per task through the normal task route (time and repeat kept), stopping at the first failure so nothing moves twice, then one undo that puts every date back. Beside it, "One by one" opens the morning Day review, the existing way to decide each task. The OverdueChip and the review banner are unchanged: they announce, the group is where the tasks are. Actions hide in privacy mode and when tasks aren't live.
- **Tab title (C41).** While no Focus session exists, My day's tab reads like "Event in 12m · 2 due · 1 late" ("ends in" during an event), on the page's existing minute tick. Counts only is the default, so a shared screen shows no names; ⚙ Privacy → Tab title adds the event's name (cut at 24 characters) or turns it off. Privacy mode always uses counts. A part only shows when its source is live, the demo keeps the page's title, and Focus's countdown always wins.

**Alternatives.** A Reschedule menu with Tomorrow / Next week / pick a day, as the research suggested: the Day review already offers those one task at a time, and "today" is the one-click batch most mornings need. Keeping P1 and deadline rows visible while the group is folded: folding is a deliberate choice, so it hides everything and the count stays in the header. A favicon dot and the app badge (also in C41): left for later, since the title alone covers the glance. Putting the event name in by default: rejected for screen sharing.

**Tradeoffs.** On mornings with late tasks, "overdue" now shows in three places (banner, chip, group header), but each does a different job. Batch reschedule moves tasks one request at a time, which is slower than a bulk call but goes through the same checked route as every other task write. Next writes its metadata title back after hydration and refreshes, so the glance watches `<head>` and puts itself back.

## 2026-12-16 — AI lines are screened for injected content; drafts with [placeholders] can't be saved

**Problem.** The AI's one-line summaries and reasons are written by a model that just read an untrusted email. Hidden text in a message can make a summary say "Security alert: call 1-800-…" in the dashboard's own voice (0DIN's Gemini summary phishing disclosure, research C73). Separately, the drafter is told to write "[new date]" rather than invent facts, so a reply or follow-up draft could reach Gmail drafts with holes in it, one click from Send (C74).

**Decision.**
- `lib/llm/summary-guard.ts` (pure) drops a summary or reason that names a phone number, link or email address the message doesn't contain, or that uses urgent security or payment language (verify your account, wire, gift card, one-time code, account locked, act now…). Summaries are also dropped when they only repeat the preview. It runs in `parseTriage`, `parseNudge` (against my own sent message), `parseClarify`'s reason, and again in `attachTriage` against the text the row actually shows, so entries stored before the screen, or saved by Claude through the MCP, are checked too.
- A held summary is stored as `summaryHeld`, so the background pass doesn't ask the model again on every render.
- The "AI" kicker on a message row says "AI summary · may be wrong" on hover and to screen readers.
- `lib/draft-placeholders.ts` finds `[...]`, `{name}`, `<your name>`, `(insert …)`, TODO/FIXME/XXX, `___` and lorem ipsum. Both draft editors list them as highlighted chips under the text (a click selects the spot), Save stays off until they're gone, and `/api/replies/[id]/draft/save` refuses with 422 too.

**Reasoning.** Drop, don't edit: a line with a hole ("Call  to confirm") reads worse than no line, and the sender's own text is right above it. Alarm words are refused even when the email contains them, because injected text lives in the email; a real security email is still readable in its preview. Contacts are allowed when the message has them, since "Dana wants a call back on 555-…" is useful.

**Alternatives.** Rewriting suspicious lines; a second model call as a classifier (cost, and it reads the same injection); hiding all AI lines behind a click. For drafts: highlighting inside the textarea with a mirrored backdrop (fragile across fonts and scroll), or warning but allowing the save.

**Tradeoffs.** Some genuine summaries are lost (a real "verify your email" sign-up, a phone number only in the body). "TBD" and lowercase "todo" aren't placeholders: they're normal writing. Markdown links and `[1]` footnotes aren't flagged.

## 2026-12-16 — Export and import this browser's settings and saved state (C82)

**Problem.** Settings live in a cookie and the rest (health check-ins, hidden banners, snoozes, alerts, Clarify's "later") in localStorage, so every device and every fresh browser starts over, and clearing site data loses check-ins for good.

**Decision.** Settings → About & advanced → Back up settings: **Export** downloads one versioned JSON file (`lib/backup.ts`) with the saved settings and every `dashboard_*` key the page reads. **Import** reads a file, runs each part through the parser that key already uses (`readStoredSettings`, `readHealthJournal`, `readLater`, each reader's own shape check), lists what would change in words, and applies it on a click. The page then reloads, because several cards hold these values in memory, and offers "Undo import" from a per-tab snapshot in sessionStorage.

**Reasoning.** Import only adds or replaces, never removes: a part the file lacks is left alone, so an export from a device with no check-ins can't wipe this one's. The preview shows labels and counts ("Hidden all-day banners: Nothing → 3 items"), never the stored keys, which can hold event names. Nothing from the server goes in the file: no keys, tokens, mail, tasks or events.

**Alternatives.** Server sync (Redis): convenient, but it moves browser-only data (health check-ins) to the server, which this project avoids. Passphrase encryption and a `?preset=` link (both in the research write-up): later, if wanted. Undo through the normal toast: lost on the reload that makes cards read the new values, hence the sessionStorage snapshot.

**Tradeoff.** `dashboard_alerted` (alerts already shown today) stays out; importing it could silence an alert.

## 2026-12-16 — MCP access log and a separate read-only token (C66)

**Problem.** Claude can write Todoist tasks through the MCP when writes are on, but nothing showed what it called, and every client held the one token that could write.

**Decision.** Every tool call goes into a content-free log (`lib/mcp/access-log.ts`): time, tool, caller, ok or failed, and for a Todoist write the task id. Never arguments, results or text. 14 days, capped at 200, in Redis or `.data/`. Settings → Connections shows "Claude · last 20 calls". `DASHBOARD_MCP_READ_TOKEN` is an optional second token that only gets the read tools, whatever `DASHBOARD_MCP_WRITES` says. It's checked first, so setting both to the same value makes that token read-only (fail closed).

**Reasoning.** OWASP's MCP guidance and the "lethal trifecta" argument: an agent that reads third-party text and can write should hold write power only where it's needed, and its actions should be reviewable. The task id is the one detail kept, so a surprising write can be found and reversed in Todoist.

**Alternatives.** Undo buttons on write rows (C66's write-up): left for later; the ids make manual undo possible today. Logging refused (401/403) requests: skipped, since anyone can send them and each would cost a store write on a public MCP deployment. Writes behind a click (C67): conflicts with the opt-in write switch the owner chose; the token split covers most of the risk.

## 2026-12-16 — Quick Add: press Q, type one line, Todoist parses it

**Problem / trigger** — Capturing a task is the most frequent action on the page, and it took the most
clicks: "+ Add task" opens the full composer, where date, priority and project are each their own chip and
menu. Ramble covers speech but needs the AI model. Todoist's own app has a one-line Quick Add ("Call dentist
tomorrow 3pm p2 #Personal") that its users already type from muscle memory.

**Decision** — Press Q anywhere (or ⌘K → "Add a task") for a one-line box. The line goes to a new
`POST /api/tasks/quick`, which hands it to Todoist's own quick-add endpoint, so Todoist does the real parsing.
Before Enter, chips preview what the words will set (date, P1–P3, #project, /section, @label, {deadline}),
from a small pure parser (`lib/quick-add.ts`) that mirrors Todoist's tokens. After adding, the toast says
what Todoist actually saved ("Added “Call dentist” · Dec 17 3:00 PM · P2"), read from Todoist's answer, and
Undo deletes the task just made.

**Reasoning** —
- *Todoist stays the parser.* A second date parser would drift from Todoist's and save the wrong day. The
  preview only reads, and the toast reports Todoist's own result, so a guess the preview got wrong is visible
  at once and is one Undo away.
- *The date chip shows the phrase, not a computed day.* Working out "next friday" locally would be a claim
  the dashboard can't back; the phrase plus the toast's real date is honest.
- *Undo deletes.* The undo rules keep a confirm on deleting an existing task because that can't be reversed.
  A task created eight seconds ago is different: deleting it returns things exactly as they were, the same
  undo Clarify already uses for the tasks it creates. Closing it instead would leave a completed stray.
- *Q, not ⌘K.* ⌘K is already the command menu, and browsers own many modifier shortcuts. Q is Todoist's
  own key. It's ignored inside fields, with a modifier, on key repeat and while any dialog or popover is open.
- *The preview is conservative.* Abbreviated weekdays only count after "next/this/on" ("Buy sun cream" is
  not a Sunday), and short forms like "tom" are left out ("Call Tom"). A missed chip costs nothing, since
  Todoist still reads it; a wrong one would mislead.

**Alternatives** — Our own parser writing structured fields (drifts from Todoist, more to maintain); the
LLM (needs a key, slower, and not needed for a syntax Todoist already parses); a persistent capture field on
the task card (takes room on the first screen for something a key can summon).

**Tradeoffs** — The preview can miss phrases Todoist understands (the toast shows them). Quick Add only
exists where Todoist is set up and privacy mode is off, like every other way of adding a task. Health gained
the undo toast so Q works there too.

## 2026-12-16 — Meeting prep without AI, back-to-back runs, deadlines at risk

**Problem / trigger** — Three research candidates (C17, C20, C75) shared one idea: the dashboard already
holds what is needed to warn about a hard stretch or to get ready for a meeting, and it doesn't need a model
or a calendar write to do it. Before a meeting, finding the last mail with the guests meant leaving for
Gmail. Three meetings in a row showed up as two separate "tight" chips. A Todoist deadline two days away
with no day set before it showed nothing, because the task wasn't due today.

**Decision** —
- **Prep in the event card.** When the card opens and the event has guests (not you, not rooms), a "Prep"
  section shows a "Recent mail with guests" Gmail search link, the last 3 threads with any guest (subject
  and date, opening in Gmail), and up to 5 open Todoist tasks that name the event or a guest as a whole word
  ("Possibly related tasks"). `POST /api/events/prep` does plain reads: one Gmail thread search plus each
  thread's Subject header, one Todoist filter. At most 10 guests, 90 days back, cached per session in the
  browser. Each part fails on its own, and the search link always works. POST keeps guests' addresses out
  of URLs and logs. Privacy mode refuses it like every detail route.
- **Back-to-back runs.** `meetingRuns()` (`lib/attention.ts`) finds 3+ meetings where each starts less
  than 10 minutes after the run so far ends; overlaps chain. A run gets one chip, "3 back-to-back 1–4pm",
  in the calendar header (or the attention strip). It replaces the "tight" chips for pairs inside it, and
  a thin amber bracket runs down the calendar column's edge. "It's fine" dismisses it like a conflict.
  Nothing is booked or moved.
- **Deadlines at risk.** `deadlineRisk()` (`lib/deadline-risk.ts`) flags a task whose deadline is within 2
  days when it has no due date on or before the deadline, or when its duration (else 30 minutes) is more
  than the free time left before it: today from now until wind-down, and later days from the day's start.
  A day whose calendar wasn't read skips that check instead of guessing. Overdue tasks are left out. One
  extra Todoist read (`deadline before: in 3 days`) finds deadline tasks that today's list never holds.
  The row gets a quiet "at risk" with the reason as its tooltip. A "1 at risk" chip sits beside Overdue
  and lists each task with why; a row opens the task's own menu, where you set its date.

**Reasoning** — Each one answers "what should I do about this?" with information the user already has, at
the moment it matters, and leaves the decision to them. That fits the dashboard's rules: no time-blocking,
no sending, no AI needed. Prep shows subjects and dates only, never bodies, which keeps it light and
private. Folding a run into one line cuts noise; the Microsoft EEG study behind it is small (n=14), so the
mark is quiet, not alarming. Deadline risk only warns. Moving work into free time is what Reclaim and
Motion do, and the owner doesn't want that.

**Alternatives considered** — AI meeting briefs (rejected: needs a model, sends mail text to it). Searching
task descriptions or comments for guests (rejected: Todoist's filter matches names, and noise grows fast).
Keeping the pairwise tight chips alongside the run (rejected: three chips about one afternoon). Booking
focus time before an at-risk deadline (rejected: no time-blocking). A "deadline passed" warning (left out:
Todoist already marks it, and it's a different decision).

**Tradeoffs** — Prep adds one Gmail search and up to 3 small header reads each time a card with guests opens
for the first time in a session. First names can match an unrelated task ("possibly related" says so).
Deadline risk adds one Todoist read per render. The "room" check is coarse: it sums free minutes and
doesn't know when you'd actually work.

## 2026-12-16 — Warn before Google's weekly sign-in ends; exact fixes for sign-in errors; a Test button per connection

**Problem / trigger** — A Google app left in Testing (what the setup guide tells newcomers to do) gets sign-ins that
Google ends 7 days after consent. The dashboard only noticed once reads failed: in week one, a newcomer's calendar
and mail cards broke with a generic "Reconnect Google". Sign-in errors were worse: the callback put Google's raw
error text in the address bar and every cause read the same, though `redirect_uri_mismatch`, `invalid_client`, a
test-user `access_denied` and a disabled API each have one specific fix. And Settings → Connections could only
say what the last page render saw; there was no way to ask "does this work right now?".

**Decision** —
- The token store keeps `connectedAt` (the consent time; a refresh carries it over; older records lack it and get
  no warning). From day 6 to day 7 My day shows one quiet line in the source notice: "Google sign-in ends tomorrow
  at 9:05am · Reconnect · Why?". Settings → Connections shows the sign-in's age under the Google heading.
- Past day 7 nothing is said: a Testing sign-in would have failed by then, so one still working means the app is
  published or Personal. `GOOGLE_OAUTH_PUBLISHED=true` silences the day-6 line for those from the start.
- `lib/google/sign-in-help.ts` maps each OAuth cause to one exact fix sentence and the setup-guide section. The
  callback only ever puts a known code in the URL (`?google=error:<code>`); My day's notice and Settings show the
  fix. A Calendar/Gmail 403 `SERVICE_DISABLED` becomes its own error ("enable the API"), not a reconnect.
- Each Connections row shows "Needs attention" with the cause and fix, "last worked N ago" through failures, and a
  **Test** button: one small read-only call (`POST /api/connections/test`, same-site only, 20 a minute, demo off),
  whose answer is in words — never a token, body or raw error — and is recorded like a page read.
- SETUP.md 5.6 explains the 7 days and the two ways out (a Personal project for new apps; publishing), citing
  Google's pages and saying what we haven't verified.

**Reasoning** — The cheapest moment to reconnect is the day before it breaks, not after a morning of empty
cards. One line, no modal, no colour alarm: it's a chore, not an incident. Exact fixes matter most to newcomers,
who can't map "invalid_client" to a field in Google Cloud. A Test button replaces "reload My day and look",
and keeping "last worked" separates a fresh failure from a long-dead connection.

**Alternatives** — Asking Google whether the app is in Testing (no API for it). Warning from day 1 or showing a
countdown everywhere (nagging; most days nothing needs doing). Making Personal the setup default (Google says an
existing app can't switch and we couldn't verify every account type, so it's documented as an option). Testing
every source on page load (costly, and Settings is deliberately cheap).

**Tradeoffs** — A published app connected without the env var sees one day of an unneeded warning per
reconnect. A sign-in made before this change shows no warning until the next reconnect. Test records live in
this server's memory like page reads, so another instance may not show them.

## 2026-12-16 — Last good data "as of", and the auto-refresh waits while you're mid-action

**Problem / trigger** — Two ways the page let the user down at the moment they looked at it. (1) A single
failed read (Todoist or Google timing out for one refresh) blanked the task or calendar card into an error,
even though the same data had loaded a minute earlier. (2) The 60-second `router.refresh()` fired whenever
it came due, so a row could move under the cursor between aiming and clicking, or the list could re-sort
behind an open task editor. Research candidates C64 and C43.

**Decision** —
- **Last good data.** Each instance keeps the newest live read of today's tasks and today's calendar in
  server memory (`lib/last-good.ts`, one copy per slice, scoped to the day and timezone). When a later read
  fails, the card shows that copy, dimmed, with the tag "As of 9:12am" in place of "Not loading". The
  source notice at the top still names the failure. The slice stays `mock`, so everything that needs
  current data (conflict chips, event alerts, editing and dragging, AI, the MCP) still treats it as
  missing. The task rows are `inert`, so nothing can be checked off or moved from an old copy. After 3
  hours the copy is dropped and the card shows its error, as before.
- **Refresh hold.** `AutoRefresh` asks `lib/refresh-hold.ts` before each refresh. It waits while a popover,
  confirm dialog or opened message is up (explicit holds through `useRefreshHold`), while the pointer is
  pressed, during an HTML drag, while focus is in a text field, and for 2 seconds after any input. When
  that clears, the waiting refresh runs within half a second. If nobody has touched the page for 5
  minutes, a hold is treated as forgotten and the refresh runs anyway.

**Reasoning** — A morning glance is worth more with nine-minute-old tasks clearly labeled than with an
empty card. "Nothing fails quietly" still holds: the label, the dimming and the notice all say the data
is old. RAM only, like the Hevy cache, because mail, tasks and events must never be persisted. The demo
returns before any of this runs, so it never shows. For the refresh, waiting for the user follows WCAG
2.2.2 (content that updates on its own shouldn't move while someone is using it). Holding until the user
is done is simpler and more predictable than diffing rows.

**Alternatives considered** — Redis or disk for the last good copy (rejected: it would persist personal
data). Showing old rows without a label (rejected: they would look current). Keeping the data but leaving
writes on (rejected: you could act on a task that has changed since). A fixed cap that forces the refresh
after N minutes even while you're typing (rejected: it brings back the shuffle; the idle release covers a
forgotten hold). A "3 new · show" pill and a ⚙ live-updates setting (deferred: the hold fixes the shuffle
on its own).

**Tradeoffs** — The copy is per server instance, so on Vercel a failure on a cold instance still shows the
error. Week-ahead, all-day banners and mail don't fall back. A page left with a popover open refreshes only
after 5 idle minutes.

## 2026-12-16 — The theme default follows the device (System), not Daylight

**Problem.** #148 made Daylight (light from sunrise to sunset) the default, but what the owner meant by "auto" was the device's own light/dark setting.

**Decision.** `DEFAULT_SETTINGS.theme` is "system" again. Daylight stays one click away in ⚙ Theme. A saved cookie choice still wins, so anyone who picked Daylight keeps it.

**Tradeoff.** A device that stays light all evening keeps the page light; Daylight remains the choice for people who want the page to follow the sun.

## 2026-12-16 — Quick fixes from the research sweep

**Problem.** The research sweep (`research-2026-12-16.md`, not committed) found small bugs that quietly cost trust: "+ Add task" saved tasks with no date, so they vanished from the Today card; "Later" said "until tomorrow" but meant 24 hours; Focused view's count left out the tasks it hid; Ambient lost its wake lock after the tab was hidden; countdowns were read aloud every tick; undo timed out under keyboard focus; the task ring and × buttons were under 24px; `/privacy` still named Anthropic and missed Composio and MCP.

**Decision.** Fix each at its root, smallest change: Add task starts on Today as a clearable chip; the copy says "Hidden for 24 hours" (true today; real snooze presets are separate work, C28); the count reads "2 shown of 5"; the wake lock is re-requested on `visibilitychange`; countdowns are `role="timer"` with `aria-live="off"`, like the clock; undo pauses on hover, focus and a hidden tab; hit areas grow invisibly to 24px; `/privacy` is rewritten from the verified `docs/PRIVACY.md`.

**Alternatives.** Changing Later to "until tomorrow morning" instead of the copy: better, but it needs presets and cross-device sync, so it waits for that work.

## 2026-12-16 — Going public: the owner's settings become everyone's defaults; Health only where it's set up

**Problem / trigger** — A newcomer's first screen used defaults nobody had chosen in a while: the system theme,
97% card opacity, and the full temperature-curve top card. The owner's day-to-day setup (Daylight theme, solid
cards, the Simple top row, comfortable density) is the one that has actually been lived with. Separately, the
Health page was reachable on the public demo, where it showed "Diary not available" and sample training: a
personal feature that only made sense with the owner's Hevy and FatSecret accounts.

**Decision** —
- `DEFAULT_SETTINGS` now matches the owner's choices: theme Daylight ("timed"), card opacity Solid, top row
  Simple. Density was already Comfortable and every other Appearance and Scenery default already matched.
- The Health page exists only where it's set up (`features.health`: Hevy, FatSecret, or the owner's health
  preferences, which the private deployment has even though its Hevy key lives only locally).
  Elsewhere `/health` is a 404 and the command menu leaves it out. The owner's deployment is unchanged.

**Reasoning** — Defaults are a product decision: the tested, used configuration is a better first impression
than a neutral one. Hiding Health instead of filling it with sample data keeps the public pitch about the
morning page and avoids showing a half-working page.

**Alternatives considered** — Sample nutrition and training for the demo's Health page (more mock data to keep
honest for a feature most people won't set up); hiding Health only on the hosted demo (a fresh copy would still
show an empty page).

**Tradeoffs** — Anyone who never changed these three settings sees the new defaults on their next load; a saved
choice in the settings cookie still wins. Daylight depends on the weather's sunrise and sunset, which the demo
and any copy with weather have.

## 2026-12-16 — Going public, steps 3–5 and 7: a guide, a checklist, a README for strangers

**Problem / trigger** — The README was written for its owner: integration "phases" in build order, file
paths, and deployment notes mixed together. Someone arriving from a link couldn't tell what the dashboard
is, whether it's safe, or where to start, and the Google step (where most people give up) was six terse
lines with no warning about the "unverified app" screen or the 7-day sign-in limit.

**Decision** —
- **Three documents, three readers.** `README.md` is a short pitch with demo screenshots, a "Your data
  stays yours" section and a Deploy button. `docs/SETUP.md` is a numbered walkthrough. The old README
  moved, unchanged apart from its links, to `docs/REFERENCE.md` for people who want every variable.
- **Lock it down before connecting anything.** The guide's step 2 is Vercel Authentication, with a
  check ("open it in a private window; you should hit a sign-in page") before any key goes in. The
  dashboard has no login of its own, so this order matters more than any other.
- **Warn about the two Google screens that look like bugs** (unverified app, 7-day expiry in Testing)
  and recommend staying in Testing and reconnecting weekly rather than publishing, which can trigger
  Google's verification for a Gmail-reading app.
- **A "Get started" checklist in Settings → Connections** (`lib/first-run.ts`): Redis (hosted only),
  weather, Google, Todoist, each ticked only when it actually works, each linking to its guide
  section. It disappears when all are done and never shows on a hosted demo that can't be set up.
- **A privacy page** (`docs/PRIVACY.md`) that lists what a copy reads, stores and sends, written from
  the code rather than from intentions (for example, it names the AI profiles kept in Redis).

**Reasoning** — Function first: a stranger should be able to answer "what is it, is it safe, how do I
start" from the first screen of the README. Ticking steps off only when they *work* turns the checklist
into a diagnostic, not a to-do list.

**Alternatives considered** — An in-app setup wizard (more code, and most steps happen in Google's and
Vercel's consoles anyway); keeping one long README (the owner's reference buried the newcomer's path);
screenshots of Google Cloud's screens (they change often and would go stale).

**Tradeoffs** — Two documents to keep in step with the code. The Google instructions name today's
console labels ("Google Auth Platform", "Audience", "Clients") with the older names in brackets, and
will drift when Google renames them again. The guide hasn't been followed end to end by someone new
yet; that's step 6.

## 2026-12-16 — Going public, step 2: every setup stage reads honestly

**Problem / trigger** — Someone setting up their own copy connects one service at a time. Between "nothing" (the
demo) and "everything" (the owner's), the page lied: a service that wasn't set up filled its card with the
demo's sample tasks and meetings, the attention strip counted those sample rows, the greeting borrowed the
sample name "Ellis", and the footer said "No more meetings today" with no calendar at all.

**Decision** —
- A service that isn't set up reads as nothing on the server (never sample rows); only the demo has those.
- Its card is hidden (`lib/setup-stage.ts`). One card left takes the full width. A quiet line names what's
  missing ("Todoist isn't connected yet") and links to Settings → Connections, which already lists every
  service with the variables it needs.
- The demo (nothing set up) keeps every card and gains a banner: "Sample data. Nothing here is anyone's real
  day." It links to Connections when run locally and to the repo's README on a hosted (Vercel) demo, whose
  Settings can't take keys.
- No name set → "Good evening." The attention strip and the footer's meeting line hide when nothing they read
  is set up.

**Reasoning** — Hiding keeps My day about the user's real day; setup has one obvious home (Connections) instead
of a placeholder in every card. The demo is the best pitch for what it does, so it stays, clearly labelled.

**Alternatives considered** — "Connect Todoist →" placeholder cards (shows what's possible, but clutters the
page you use daily); a sparse real page instead of the demo (a first look would show almost nothing).

**Tradeoffs / open questions** — With only Todoist set up, the all-clear line still mentions replies. The Health
page wasn't part of this pass.

## 2026-12-16 — Going public, step 1: MIT license and no personal defaults in the code

**Problem / trigger** — The repo is public, but with no license nobody could legally reuse it, and the owner's own
life was built in: nutrition targets and rest days as code defaults, school and lab names in comments and examples,
home towns in docs. A fresh copy would have greeted a stranger with someone else's diet and training week.

**Decision** —
- MIT license (simplest to adopt, and fine for a portfolio piece).
- Rest days and nutrition goals move to `NEXT_PUBLIC_HEALTH_REST_DAYS` and `NEXT_PUBLIC_NUTRITION_GOALS`
  (`lib/owner-prefs.ts`); both start empty. They're `NEXT_PUBLIC_` because the browser needs them and they aren't
  secrets. The journal migration only applies goals a deployment sets, so an unset one never wipes saved goals.
- Personal names and places in code comments, tests, `.env.example`, README, CLAUDE.md and this log become
  generic ("the backup model", "example.edu").
- Git history was scanned for key-shaped strings and committed env/token files: none (one hit was an npm
  checksum). History is not rewritten: nothing secret is in it, and rewriting a public repo breaks forks and links.

**Alternatives considered** — Keep the defaults and document them (a newcomer still inherits them); a
`CLAUDE.local.md` split (gitignored files don't reach worktrees, so the project's own sessions would lose
context); rewriting history (no gain without a leaked secret).

**Tradeoffs / open questions** — The owner's deployment must now set the two variables to keep its rest days
and preset goals. Goals already saved in a browser are unaffected.

## 2026-12-16 — Join from the calendar's readout; unanswered invites hold no time

**Problem.** Joining a call meant opening the event card and finding its link, several times a day; the Join pill
lived only on the archived `PlanCard`. Separately, an invitation not yet answered counted exactly like an accepted
meeting: it raised conflicts against meetings already accepted, turned turnarounds "tight", ate the free gaps and
pushed days to "heavy". Google itself treats invitations needing a response separately.

**Decision.** Join: the Now/Next readout gets a filled Join pill from ten minutes before a meeting with a call link
until it ends, and `j` opens it (ignored in fields, dialogs and with modifiers). If the readout shows a different
event (back to back: "Now Deep work", the Standup starting in 9 minutes) the pill names the call: "Join Standup".
Only https links on known meeting hosts are used (`lib/meeting-link.ts`: Google's Meet link, its conference entry,
then a Zoom/Teams/Meet/… URL in the location or description), since the key opens it in one press. Invites:
`AgendaEvent.response` carries your own answer; `needsAction` is handled like `free` (`takesTime` in
`lib/event-status.ts`): out of conflicts, tight turnarounds, free gaps, booked hours and the Clarify clash checks.
It's drawn with a dashed edge and a faint ink hatch (tokens only, every palette, no blue), still gets the readout
and Join, and the event card says "Not answered yet. Going?" above Yes / No / Maybe (`sendUpdates=none`), now with
Undo that restores the previous answer.

**Reasoning.** Function first: Join is the most frequent calendar action and costs nothing to show near the time.
An unanswered invite is a question, not a commitment, so it shouldn't produce false conflicts; answering it is one
click from the block. Maybe stays busy: it's a soft yes, and hiding it would hide real clashes.

**Alternatives.** Join on every block (noise all day); a separate "Invites N" chip (deferred; the hatch already
marks them in place); a setting to count tentative as free (deferred until it's asked for); outlined vs hatched
for different answers (one look is easier to learn).

**Tradeoffs.** A link on an unknown host (a company's own video tool) gets no Join pill or key, and no "Join call"
row in the card; the event still opens in Google Calendar. An unanswered invite that overlaps an accepted meeting
shows no conflict, so the clash only surfaces once you accept it. Work/school invites (read through Composio) are
hatched too but can't be answered here.

## 2026-12-16 — Keyboard-first panels and a click alternative to dragging onto the calendar

**Problem.** The daily rituals (the day review, Clarify, the Messages card) were mouse work on a laptop. Clarify had
its own keys, but the review and Messages had none, and nothing listed them. Separately, putting a task on the
calendar only worked by HTML5 drag: mouse only, so no keyboard, touch or switch access (WCAG 2.2 SC 2.5.7).

**Decision.** One table of single-key shortcuts (`lib/shortcuts.ts`) drives behavior, hints and the list. The
vocabulary is shared: J / K (or ↓ / ↑) move, D done, T tomorrow (a task in Clarify and Messages, where there's no
date), L later, A archive (accept in Clarify), E open or edit, X delete with its confirm, Esc out. The day review adds
N today (morning only), W next week, P pick a day, S someday. The Messages card adds R reply (opens Gmail or Slack;
nothing is sent). Keys count only while focus is inside the panel (`data-keyscope`), never in a field and never with
⌘/Ctrl/Alt, so ⌘K, ⌘Z, ⇧P and Join's page-wide J keep working (Join now ignores keys from inside a keyed panel). `?`
anywhere opens a list of every shortcut, also found through ⌘K. Each panel shows a one-line hint (hidden on touch
screens) and its buttons carry `aria-keyshortcuts` and a title. For the calendar: the task menu gets "Put on
calendar…" (C): a list of today's free stretches the task fits in, from `freeSpans`, soonest first, until wind down.
Choosing one makes exactly the event a drop makes (`POST /api/events` with `taskId`), with Undo.

**Reasoning.** Function first: these are the actions done every morning and night. One vocabulary is easier to learn
than three, and scoping keys to the panel with focus avoids stealing letters from the rest of the page. The calendar
picker is deliberately a menu item the user opens, never a suggestion on the page, which respects the owner's dislike
of time blocking while closing a real accessibility gap and making the action work on an iPad.

**Alternatives.** Page-wide single keys (collide with Join, Quick Add and typing); a full ⌘K palette over tasks, events
and messages (the research judges called it scope creep with accessibility pitfalls; the existing ⌘K now lists the
shortcuts instead); a time field in the menu instead of a slot list (more typing, and it could land on a meeting);
proposing the next free gap on the row itself (that's time blocking by suggestion).

**Tradeoffs.** Clarify keeps T = task, so T means "tomorrow" in the review but "task" in Clarify and Messages; the
overlay lists both. Messages keys need a row to have focus first (Tab or a click); J from the card's chips isn't
caught. The slot list starts at gap starts (plus one an hour later in a long gap), so an exact 3:10 still needs a drag
or Google Calendar. Delete in the review keeps its confirm, so X is two steps.

## 2026-12-16 — "Since you last looked" line, and a glance line under Ambient's clock

**Problem.** Coming back to the dashboard after an hour, nothing said what had changed: every count looked the same
whether it was new or had sat there all morning (research C42). Ambient, the full-screen clock, was decorative: left
up on a spare screen it couldn't tell you a meeting was about to start or that something needed you (C36, C44).

**Decision.**
- *Since you last looked.* The browser keeps one small snapshot in localStorage (`dashboard_last_look`): when the
  page was last visible and short FNV hashes of the ids it showed (messages, today's events with their start/end,
  open tasks). After 30 minutes or more away (and under three days), one dismissible line appears under the source
  notice: "Since 2:10pm: 2 new messages, 1 event moved, 3 tasks done or moved." When nothing changed it says
  "nothing new". Only live slices are compared, events and tasks only within one day, and on a tab return the line
  waits for the refresh (or 8s) so it never compares stale data with itself. Off in privacy mode and the demo.
- *Ambient glance.* One low-contrast line under the clock's date: the next event as relative time ("Standup in
  12 min", or "Review · 30 min left" while it's on) and the attention strip's rolled-up count ("3 need you", the
  same `attentionChips()` total, minus "It's fine" conflicts and snoozed replies). At 10 minutes or less to a start
  the line steps up — full strength, larger, bold, with an accent bar — statically: no animation, no sound. Each half
  shows only when its data is live (never in the demo or after a failed read). Tapping the event leaves Ambient and
  opens its detail card; tapping the count leaves and focuses the Messages/attention strip; tapping anywhere else
  still just exits. ⚙ Privacy → **Ambient glance**: Names and times (default), Times only ("Next event in 12 min"),
  or Off. A `?now=` preview now holds Ambient at that hour, so the glance can be previewed.

**Reasoning.** Peripheral displays work when change is visible and the rest stays quiet (Matthews; Weiser & Brown):
one line of deltas and one line of "what's next" beat re-scanning every card. Hashing ids keeps the snapshot useless
to anyone reading storage, and storing times only for events is what lets "moved" be told apart from "new". "Done
or moved" is honest: a task leaving today's list may have been rescheduled, and the snapshot can't tell which.
The accent goes on a bar, not the text, so the step-up reads on every sky. Times only is for an Ambient screen
others can see, without switching the whole page into privacy mode.

**Alternatives.** Marking each changed row with an accent (more precise, but touches every card and gets noisy;
deferred); a server-side "last seen" (would follow you across devices, but means storing activity on the server);
the full C44 salience ladder and a needs-you line on the main page (duplicates the Messages strip and chips, which
already sit on the first screen); a gentle pulse or chime near a meeting (rejected: calm, and reduced motion).

**Tradeoffs.** The comparison is per browser: looking on the phone doesn't reset the laptop's line. Message rows
from a Composio inbox that failed to read and then came back count as new. In Messages mode the count is the
attention chips' (conflicts, tight turnarounds, overdue, personal replies, waiting on), not every Slack or work row.

## 2026-12-15 — iPad upright: side by side, not stacked; "All clear" without logos

**Problem / trigger** — On an upright iPad the owner wants calendar and tasks next to each other, like reading
a page; the first tablet pass stacked them. Separately, the all-clear bar's channel chips with logos read as
distracting when there's nothing to act on.

**Decision** —
- *Portrait tablets (700–1100px):* two columns at the user's saved split (default 54/46), both cards as tall as
  the screen allows below the top card and Messages, each scrolling inside, so the day and the list are visible
  at once and "+ Add task" stays on screen. Narrow-column tidying: tighter card padding, the task count hidden,
  the project under the task name. The hour gutter widens to 64px on touch tablets so the larger labels
  ("11:00am") aren't clipped.
- *All clear:* one line beside the heading — a small check, "All clear", then the channels as muted text
  ("Work · School · Personal"). No pills, no logos. Same bar height; the settle animation now just fades the
  line in and draws the check.

**Reasoning** — At 744–1032px each column is 330–480px: enough for event blocks and one-line task names, and
the side-by-side view is the dashboard's core (time against to-dos). Tall cards use the portrait height the
stack used to spend on scrolling. For the empty state, logos are a call to look; with nothing to do the bar
should recede.

**Alternatives considered** — Keep the stack (previous pass; rejected by the owner); a narrower agenda list in
place of the hour grid (loses drag-to-plan); for all clear, "0" chips or logos-only rows (both still busy).

**Tradeoffs / open questions** — At the iPad mini width the task column is ~330px, so long task names wrap to
two or three lines. The channel names are text only, so Work/School/Personal are distinguished by word.

## 2026-12-15 — Messages, all clear: the channel chips at rest

**Problem / trigger** — With nothing waiting, the Messages bar became one sentence: "No messages waiting on
you. Slack and all three inboxes are clear." It read as a tagline, broke the bar's visual language (heading,
logo chips, a link on the right), changed the bar's height, and claimed every channel was clear even when one
wasn't connected or its read had just failed.

**Decision** — The empty bar keeps the full bar's shape. The heading stays; each channel that was *read this
render* keeps its pill with its logo and name, at rest (name in soft ink), and a small check sits in the
channel-tinted badge where its count was; "All clear" sits where "Show all N" does. Same padding and 28px chips,
so the page doesn't move when the last message goes. The chips aren't buttons (nothing to open); screen readers
hear one status line ("Nothing waiting in Slack, work mail, school mail or personal mail."). When the last
message is cleared in this tab, the bar settles once: chips ease in, checks draw one after another, "All clear"
fades up (off under reduced motion or Motion → Still; a page that loads clear doesn't animate).
- *Which channels*: `DashboardData.channels`, set in `dashboard-data.ts` from each Composio read (a failed read
  is `null`, so that channel is left out rather than shown clear) and the personal inbox when Gmail answered.
- *Widgets*: the 1-row strip is the same bar on one line. Taller sizes keep the bar and fill the empty body with
  one centered check and "Nothing waiting on you" (the bar's "All clear" steps aside, so it's said once).
  Narrow widths drop the chips, which can't fit four, and show "Work · School · Personal" as a quiet line,
  after "All clear" in a strip or under the body's line.
- *Phones*: "All clear" stays beside the heading, chips on the line below.
- *Preview*: `?comms=clear` renders Messages with nothing waiting, leaving every real message untouched (they're
  only left out of that render), so the state can be checked without archiving or marking anything read.

**Reasoning** — An empty state should confirm *what* is clear, not just *that* it is; the chips already name the
channels, so showing them at zero answers "is Slack even connected?" at a glance, in the same place the counts
live. Keeping geometry identical avoids a layout jump at the very moment of satisfaction. A check is calmer
than a "0" (zero reads like a metric; a check reads like done) and the tint keeps each inbox's identity.

**Alternatives considered** — (1) A single "All clear" with the channel logos in a row: calmer still, but three
identical Gmail logos can't tell work, school and personal apart without names, and it no longer looks like the
bar it replaces. (2) Chips with "0": consistent, but reads as a scoreboard. (3) A friendlier sentence: still a
tagline, still a height change, and it can't honestly list channels it doesn't know about. (4) Hiding the bar:
saves space but makes "nothing waiting" indistinguishable from "not loaded".

**Tradeoffs / open questions** — A channel that failed to read disappears from the chips rather than showing a
warning there; the existing source notice already says what failed. The settle is triggered by this tab's own
clears (and snoozes); a message cleared elsewhere simply arrives clear on the next refresh, without animation.

## 2026-12-15 — iPad: portrait stack and touch comfort

**Problem / trigger** — On the iPad the dashboard felt unplanned in portrait and "a little harsh" overall.
Audit at 744×1133 (iPad mini), 820×1180, 1024×1366 and 1180×820, light and dark: below 900px the page
fell to the phone stack, where the calendar took 72% of the screen and the task list started below the
first screen (y≈1216 on a 1180 screen); at 744 the phone rules also stacked the clock under the greeting
and drew the tall phone curve, so the top card alone was ~290px. At 1024 portrait the split kept two
columns but stopped at 780px, leaving ~40% of a tall screen empty. Every Messages button, channel tab,
"Now", the up-next ×, the footer links and the ⚙ were 24–32px tall; row text was 12–14.5px, small at a
stand's distance; a tapped task kept its gray hover after the finger lifted.

**Decision** — One block at the end of `globals.css`:
- *Portrait tablets* (`orientation: portrait`, 700–1100px wide): calendar over tasks, each full width. The
  calendar gets a fixed share of the screen (`clamp(380px, 44svh, 620px)`, ~6–9 hours; it already scrolls
  inside and opens on now), so the task list starts on the first screen (y≈877 at 820×1180); tasks then run
  at their own height and the week strip follows. No split handle. Seven week days stay side by side.
- *Top card on tablets* (portrait, and touch landscape up to 900px tall): one row — greeting and weather
  beside the clock — with the wide, short curve and tighter padding (263→235px at 820).
- *Touch tablets, either orientation* (`pointer: coarse`, ≥700px): task names 16px and meta 13.5px,
  Messages text 15px, calendar titles 13.5px, slightly roomier task rows; every button, tab and link 44px
  (the ⚙ through an invisible hit area, so it keeps its size); the up-next × always visible; no sticky hover
  on task rows; dark ink a shade below paper-white (#E4DFD4, ~13:1) so text doesn't halo on glass.

**Reasoning** — Calendar and tasks are the two things the page is for; in portrait the old stack showed
only one of them. Stacking uses the height a tall screen has, and gives both full-width rows (event names
and "Project / Section" don't truncate), instead of two ~350px columns where the task column is mostly
empty below six rows. "Harsh" on a tablet was mostly density and tiny targets, not palette: light ink and
the secondary-text ratios stay as they are (they were set for daylight), so both palettes keep their identity.

**Alternatives considered** — *Split kept in portrait, both columns filling the screen height*: more hours of
calendar, but at 744–820 the columns are ~330–380px, the task column is mostly blank, and rows truncate;
it's the better fit only at 1024 wide, and one portrait rule is simpler to reason about. *Tasks above the
calendar*: puts the list first, but "Today" with the now line is the page's anchor. *CSS `zoom` on tablets*:
one line for bigger type, but it shifts pointer coordinates that the calendar drag and split handle rely on.
*Softer light ink*: rejected; the light palette's ratios were chosen for daylight and stay.

**Tradeoffs / open questions** — With Messages expanded (its saved choice), five open rows still push the
calendar below the first screen in portrait; capping the open list with its own scroll would add a third
scroll area on a touch screen, so it's left as the user's choice for now. Short timed events (15 min) stay
20px tall: their height is their duration. The touch rules key on `pointer: coarse`; an iPad driven by a
trackpad still reports coarse, so it gets them too, which is the intent.

## 2026-12-15 — The icon rail is archived; the footer's ⚙ leads to the other pages

**Problem.** The left icon rail (`DashboardNav`: My day, Health, Settings) sat beside every page and took ~66px of
width on desktop and ~54px on a phone, every visit, for three links used a few times a week. The owner found it in
the way. Settings was already reachable twice (the rail's gear and the footer's ⚙).

**Decision.** Stop rendering the rail on My day, Health and Settings; keep `DashboardNav.tsx` in the repo as
archived, like `DayArc` and `PlanCard`. The content takes the full width at every size. The footer's ⚙ (now
"Pages and settings") opens with the other pages at the top: My day, Health and Settings minus the one you're on
(`placeLinks` in `settings-registry.ts`, tested), as 44px rows, then the quick settings as before. Links keep the
presentation and location overrides the rail kept (`CARRIED_PARAMS`), and Settings still remembers it came from
Health. Opening the menu moves focus to its first link; Esc closes it and returns focus to the ⚙, whose hit area is
44px while it still looks like a small circle. Health gets a quiet "← My day" above its title, the same link Settings
already had, so the way back is at the top of the page, not only in the footer.

**Reasoning.** Function first: the day's content is what the screen is for, and moving between pages is rare.
The ⚙ was already where people go for "the rest"; putting the pages there makes one place for navigation instead
of two. A back link at the top covers the common trip (Health → My day) without scrolling.

**Alternatives.** A collapsible rail (still a gutter, plus a toggle to learn); a top bar or tabs (costs vertical
space on the first screen, which matters more than width); keyboard shortcuts only (not discoverable, nothing on
touch); moving Health into the ⌘K menu only (already there, but not a visible path).

**Tradeoffs.** Health and Settings are one click deeper from My day (⚙ → Health) and no longer visible at a glance;
My day has no on-screen sign that a Health page exists until the ⚙ menu is opened.

## 2026-12-11 — Widgets, round four: a design for every size

**Problem / trigger** — Resizing worked, but the calendar, tasks and Messages were one layout squeezed or
stretched: at three columns task names wrapped a word per line, at two rows a widget was mostly heading,
a 12-column calendar was one empty day column, and Messages rows wrapped their buttons into stacks.

**Decision** — Each of the three has named *forms*, chosen from its size (`widgetForm` in
`lib/widgets.ts`, set as `data-form` and read by `useWidgetSize`), and every size it allows maps to one:
- *Calendar*: under 5 rows or 4 columns it's an **agenda** — what's left today, with "Free until 12:00pm ·
  2h" rows between events (free time to wind-down, like the day view's gaps); wide and short, those rows
  run side by side as tiles. From 4×5 it's the hour grid; from 9 columns the grid gets a **Coming up**
  panel with the next days that have events (from the week data already loaded).
- *Tasks*: 2–3 rows → one line per task and "+ Add task" moves into the heading; 3 columns → no project
  line or count, footer keeps Add and Clarify; 8+ columns → project on the task's own line, like Todoist.
- *Messages*: 1 row → the channel tabs; 7+ columns and 5+ rows → full rows (text and AI line held to two
  lines, actions beside); anything between → **compact** rows (who · subject · when, one line of text) whose
  actions appear when you open the row, which already shows the whole message with its own buttons.
- Minimums changed to match: calendar 3×2 (was 4×5, now usable as an agenda), tasks 3×2. On a phone,
  where half a row is ~140px, the calendar, tasks, Messages and week always take the full width.

**Reasoning** — Phone widgets don't scale one layout; small, medium and large are different designs of the
same purpose (iOS Calendar's Up Next vs. its day list). The forms keep each widget's job — what's next,
what to do, who's waiting — doable at every size, and the content decides, not the pixels.

**Alternatives considered** — Forbid more sizes (simpler, but small calendars and short task lists are
useful); a multi-day hour grid when wide (much larger change to `DayCalendar`); hover-only message
actions (fail on touch).

**Tradeoffs / open questions** — Compact Messages need one click before acting. The agenda doesn't
support dragging tasks onto it (the hour grid does). Forms are by grid cells, so a very narrow window
still uses the desktop form until the phone breakpoint.

## 2026-12-11 — Widgets, round three: a fixed grid you can see

**Problem / trigger** — Using round two: resizing glitched uncontrollably, especially while scrolling; the
auto-reflow got in the way; there was no way to see where a widget could go; Messages wasn't a widget; and
the wiggle didn't read well as "edit mode".

**Decision** —
- *Fixed positions.* Each widget has its own cell (x, y) on the 12-column grid. Moving or resizing one never
  moves another: a drop on taken cells is refused (the preview turns red and the widget glides back), and
  resizing stops at a neighbour or the grid's edge. Shrinking leaves the gap for you to fill.
- *Blueprint.* Editing shows every cell as a dashed tile, plus four spare rows below to move or grow into;
  while dragging, the landing spot is outlined in the accent (or red when blocked).
- *No wiggle.* Editing is signalled by a sticky "Editing layout" bar with Add / Reset / Done, the blueprint
  behind a lightly tinted grid, and widgets outlined with their content dimmed. Nothing moves on its own.
- *Messages is a widget.* The Messages card lives on the grid (min 4×1): one row is the old strip of channel
  tabs; from three rows the messages list shows and scrolls inside it; narrow widths stack each row.
- *Glitch fix.* The resize was computed from the widget's live position, which dense packing kept changing as
  it grew, so the size flip-flopped; the slide animation made it worse. Both gestures now work from where the
  pointer started, in page coordinates (so scrolling mid-gesture, by wheel or by holding near the window's
  edge, behaves), against the layout as it was when the gesture began.

**Reasoning** — A fixed grid is what makes a blueprint meaningful: what you see is where it stays. It's
Android's launcher model rather than iOS's flow, which suits a desktop dashboard where you arrange once.

**Alternatives considered** — Keep reflow but slow it down (still surprising); push neighbours down on
collision like react-grid-layout (the "auto adjusting" that was in the way); a subtler wiggle.

**Tradeoffs / open questions** — Gaps stay until you fill them. Phone width ignores positions (reading order,
two columns) and arranging is offered on the wide grid only. A size that doesn't fit where the widget sits is
greyed out in the size menu; move it somewhere roomier first.

## 2026-12-11 — Widgets, round two: editing them the way a phone does

**Problem / trigger** — Feedback on the first prototype: copy how phones do widgets. Moving one should
visibly push the others out of the way; each widget needs a smallest size that's still useful; and the edit
UI felt unfriendly (a heavy sheet over every card, arrow buttons, a plain dropdown to add one).

**Decision** — Borrowed from both phones:
- *iOS:* press and hold any widget (or Edit widgets) to enter a jiggle mode where content stays visible; a
  "−" badge removes one, with Undo; a chip names its size (Small / Medium / Large, or Custom) and opens a size
  menu with those named sizes; a gallery shows a live preview of the widget at the picked size before adding
  it; Done, Esc or a click on empty space ends editing. Small widgets are about square (2×2), Medium twice as
  wide, Large twice as tall again. On a phone-width screen the grid has two columns, so small widgets pair up.
- *Android:* each widget declares its smallest useful size and its largest (like `minResizeWidth` /
  `maxResizeWidth`), and handles on the right edge, bottom edge and corner resize it one cell at a time
  between them. The size menu also steps width and height and says the limits.
- *Both:* dragging uses pointer events (so touch works too): the widget follows the finger, the one under it
  gives up its place, and every other widget glides to its new spot (FLIP animation; none with reduced motion).

Minimums, with the reason: calendar 4×5 (narrower cuts event names to a word; shorter shows about three
hours), tasks 3×3 (heading plus two or three tasks), week 6×3 (seven day columns), small widgets 2×2.

**Reasoning** — Order-based reflow is how iOS behaves and needs no collision engine: the grid fills in
order, so moving one widget shifts the rest predictably. Ranges plus named sizes give Android's freedom
without losing iOS's easy defaults.

**Alternatives considered** — Free placement on cells with push-down compaction (Android's launcher,
react-grid-layout): leaves the holes and overlaps to manage. Keeping HTML5 drag: no touch, and no live reflow.

**Tradeoffs / open questions** — While editing on touch, the page scrolls only by dragging a widget near the
top or bottom edge. Dense packing can still pull a small widget into a gap ahead of a big one. Per-widget
options (which calendars Next up reads, how many Focus tasks) are the next step if this direction sticks.

## 2026-12-11 — Prototype: cards as widgets (`?layout=widgets`)

**Problem / trigger** — A PM Projects task: phone home-screen widgets make the home screen powerful; could the
dashboard be a set of connections, each offering widgets that can be resized in height and width, within limits?

**Decision** — An opt-in Layout → Widgets (⚙, ⌘K, `?layout=widgets`). Under the top card and Messages line, the
cards become a 12-column grid of fixed 72px rows. Each widget lists the widths and heights it allows; Edit
widgets lets you drag one to a new place (or use ← →), drag its corner to resize (it snaps to the nearest
allowed size), step width and height with − / +, remove it, or add one from a tray that offers only widgets
whose connection is on. Besides the calendar, tasks and week, four new small widgets: Next up, Focus (the same
ranking as Claude's `get_focus`), Messages (counts by channel) and Weather. They show more lines as they get
taller. The arrangement lives in the `dashboard_prefs` cookie, so the server draws it with no jump. Narrow
screens stack every widget at its height. Classic stays the default.

**Reasoning** — Allowed sizes per widget are how phone widgets work, and they keep content from breaking: a
calendar can't be made two columns wide. Snapping over free resizing keeps the grid tidy without a collision
engine; CSS grid's dense flow fills gaps the way a home screen reflows. Offering widgets by connection follows
the task's "dashboard as a bunch of connections" idea and reuses the Connections switches.

**Alternatives considered** — Free-form drag-anywhere canvases (react-grid-layout style): more power, a new
dependency, and overlapping layouts to manage. Three fixed sizes (S/M/L) only: simpler, but the task asked for
height and width separately. Saving per browser in localStorage: the page would draw the default first.

**Tradeoffs / open questions** — Prototype. Dragging to reorder is mouse only (HTML5 drag); touch uses the
arrows. The Messages line stays above the grid because it opens in place and doesn't fit a fixed cell. Dense
flow can reorder visually around a big widget. Small widgets are read-only; whether they should act (complete
the Focus task, open a message) is the next question.

## 2026-12-11 — Follow-up: Settings looks like the rest of the dashboard

**Problem / trigger** — Reviewing the first Settings page, it read as a different product: a flat canvas with
no sky, no icon rail, no cards, its own buttons and no footer.

**Decision** — Settings now renders inside the same shell as My day and Health: the `.morning` wrapper with
the same classes and `data-theme`/palette/look/cards/glass/logos attributes, the page scene (resolved like
Health's), the `DashboardNav` rail (no item marked, until Settings joins it in phase 3), the section list and
the open section as `.card`s with a `.card__title` heading, the existing `rq__btn` buttons and ⚙ segmented
controls, Health's compact title bar, and the footer (date, legal links, ⚙). Its own CSS is only layout.

**Reasoning** — One visual language: Clean/Cards, Solid/Glass, card opacity and every palette apply to
Settings for free, and a later change to cards or buttons lands everywhere at once. No parallel style system.

**Tradeoffs** — Settings fetches today's weather (as Health does) to draw the sky; with Plain or Still it
skips the fetch unless the theme is Daylight.

## 2026-12-11 — A real Settings page, with Connections as a section (phase 1 of "industry standard")

**Problem / trigger** — The ⚙ footer popover had grown to about 24 segmented controls and four hour fields in
one flat list: no sections, no descriptions, no reset, options that appeared and vanished with no word why,
and options for My day showing on Health. Connections was a second popover, on My day only, missing Hevy,
FatSecret and Notion, with no way to connect or disconnect Google except an error link or typing
`/api/auth/google/logout`. Products people trust (Linear, Notion, Todoist, Vercel) put this in one Settings
surface with a section list. This is phase 1 of five (Settings + Connections; then keys in the UI, one app
shell, shared components, ⌘K).

**Decision** — A `/settings` route with a section list on the left (General, Appearance, Scenery, Calendar,
Privacy, Connections, About & advanced) and the open section beside it; `/settings/<section>` deep-links one.
Every setting is a row with a label, a one-line description and its control, defined once in
`lib/settings-registry.ts` (section, URL parameter, pages it affects, when it shows). The ⚙ stays in the
footer as a *quick menu* (theme, light palette, privacy, and density on My day) with "All settings…".
Connections lists every source in groups (Google, tasks and notes, Composio, Health, weather and AI) with its
status, when it was last read, what it powers, and how to connect it: Connect / Reconnect / Disconnect for
Google, a link to FatSecret's connect page, and "Set up with environment variables" with the names and a copy
button for the rest. The footer's "Connections" keeps its health dot and opens that section.

**Reasoning**
- *A route, not a full-screen overlay.* A URL can be linked to (the footer, the Todoist empty state, the
  Google sign-in's return), Back works, a phone's "list, then section" is just two URLs, and the page renders
  on the server from the same cookie and query as the pages, without loading the whole dashboard's data. An
  overlay inside `Dashboard` would need every page's data loaded to open it, a focus trap, and no deep link.
  It also leaves the seam phase 3 needs: a Settings item in the nav rail is one link.
- *Reset per section, with undo.* macOS, VS Code and Chrome reset per setting or globally; with sections, a
  section-level reset is the common middle (it doesn't throw away your theme to fix your day hours). It drops
  the section's fields from the cookie rather than writing the defaults, so the deployment's env
  (`DASHBOARD_ARC_FROM`) still counts, and offers the dashboard's usual Undo. Privacy, Connections and About
  have no reset: one switch, or nothing that is a preference.
- *Dependent options stay hidden, but say so.* Card opacity, Light sky and Sky time still only appear when they
  do something; in their place the page says what brings them back ("appears when Sky is Time of day").
- *A link that pins a setting says so.* With `?theme=dark` in the URL, the row says the link is setting it
  and offers "Use your saved setting" (the same page without that parameter), instead of a click that seems
  to do nothing.
- *"My day" tags and a page-aware quick menu.* Settings that only change My day carry a small tag on the page,
  and Health's quick menu leaves them out.
- *Last read without reading again.* The Connections section never calls Gmail, Todoist or Hevy. Each My day
  and Health render records what it saw (state, short reason, time; never data) in memory
  (`lib/connection-record.ts`), and the section shows "Read 4 min ago", "Synced 2 h ago" or the last
  failure. Whether Google and FatSecret are signed in is one store read each.
- *Disconnect asks first.* It can't be undone with Undo (only a new Google consent brings it back), so it opens
  an inline confirm with focus on Cancel; Escape backs out.

**Alternatives considered** — A full-screen settings view over the page (no deep link, heavier); a global
"Reset all settings" (one click loses everything); keeping Connections as a popover beside a new page (two
places for one thing); reading every source live when Connections opens (slow, and Gmail's rate limit).

**Tradeoffs / open questions** — "Last read" lives in one server's memory: after a restart, or on another
Vercel instance, a row says it hasn't been read here yet until My day or Health loads. Hevy, FatSecret and
Notion have no per-browser switch yet (they aren't read through `dashboard-data`'s `use` map). Event alerts
stay in localStorage (a browser permission), so a Calendar reset leaves them alone and says so. Settings stay
per browser (a cookie), as before. Entering keys in the app (phase 2), the shared shell with Settings in the
nav rail and the same footer on every page (phase 3), shared Button/Dialog components (phase 4) and a ⌘K menu
(phase 5) are next.

## 2026-12-11 — Suggested tasks look and edit like Todoist's quick add

**Problem** — A suggested task showed up as a sentence ("Make it a task", the title in quotes, a few fact pills). To change one part, like the date or the project, I had to press Change and use a different-looking form. Tasks I make by hand used a third layout. None of them looked like the Todoist I use all day.

**Decision**
- **One composer, copied from Todoist's quick add** (recorded from the app):
  - the task name, then the description;
  - a row of chips: Date, Deadline, Priority, Labels, Duration;
  - the project at the bottom left, and the button at the right.
- **Each chip opens its own small menu:**
  - Date: type a date, Today / Tomorrow / This weekend / Next week, a month calendar, a time, and repeats.
  - Deadline: "3 days / 1 week / 1 month after date", or a calendar.
  - Priority: P1–P4 flags.
  - Labels: checkboxes, or type a new one.
  - Project: search, with sections.
- **Set chips show their value in Todoist's colors,** each with an × to clear it:
  - date by nearness: today green, tomorrow orange, this week purple;
  - the deadline in purple, "In 4 days";
  - the flag in its priority color.
- **In Clarify, a task suggestion *is* the composer,** filled in by the AI. Any part can be edited in place. The button ("Add task, clear email") adds it as shown, and edits still count as corrections for the learning loop.
- **"+ Add task" and the Messages task form use the same composer.**

**Reasoning**
- Seeing the task exactly as it will land in Todoist makes a wrong project or date obvious at a glance.
- Fixing it is one click on that chip, not a mode switch.
- One layout everywhere means nothing to relearn.

**Alternatives considered**
- **Keep the sentence card and restyle the Change form:** still two steps to fix one field.
- **Parse dates and priorities typed into the name** (Todoist's inline highlighting): more fragile. Typed dates still work in the Date menu, where Todoist parses them.

**Tradeoffs / open questions**
- Reminders, attachments and location aren't here. The REST API can't set them on this plan, so they stay in Todoist.
- Duration only sticks when the date has a time (Todoist's rule), and the composer says so.

## 2026-12-11 — The AI learns from every change; email is archived, never deleted; other choices one click away

**Problem** — Four frictions after a week of real use:
- **No learning from corrections.** A wrong suggestion I corrected taught the AI nothing, apart from task wording.
- **Hard to do something else.** Doing something other than the suggestion meant opening Change first.
- **Email could be deleted.** "Let it go" on personal mail moved it to Gmail's Trash.
- **Bland and unrewarding.** Every outcome looked the same, and finishing a session felt like nothing.

**Decision**
- **A learning loop.** Acting on any suggestion (Clarify or Messages) records whether it was kept or changed.
  - A change is kept as a correction in my own words: "suggested File under Jobs → chose Task in Life Admin".
  - The newest corrections of each kind go into every following prompt, Claude's and the backup model's.
  - The weekly re-learn folds the lasting ones into the task and email rules.
  - A pill shows "AI right N of M this week". It opens the list of lessons, and any lesson can be forgotten.
- **An "Or" row on the suggestion card.** Every other choice is one click away, with a letter key for each.
  - Done, Archive and Someday act at once, with undo.
  - File shows the labels right there.
  - Task, Event, Reply and Waiting on open the form already set to that choice.
- **Archive, never delete, for email.** Clarify's let-go and the AI's triage action are now "archive": out of the inbox, kept in All Mail.
  - The reply queue's Trash button became Archive.
  - Old "trash" answers and profile examples read as archive.
  - It's enforced like never-send: `googleFetch` refuses Gmail's trash, untrash, delete and bulk-delete calls, and the build check refuses code that names them.
  - Archive needs no confirm, and emails can now be batch-accepted.
- **Outcome colors and small rewards.**
  - Each outcome has one hue everywhere: the suggestion card's edge and wash, a dot on list rows, the "Or" chips, the form, and Messages' suggested action.
  - The progress bar is fuller, and the done count pops each time it grows.
  - "All clear" gets a short burst of the outcome colors and the week's AI score.
  - Styled in the page's clean language: a thin colored bar is the only marker (as on the Messages chips and calendar), choices are text buttons that highlight on hover, and the suggestion card is flat with a hairline. A first pass with tinted washes and outlined pills read louder than the rest of the page.

**Reasoning**
- Corrections are the cheapest training data there is, and they're given anyway.
- Feeding them straight into prompts makes the next suggestion better the same day. The weekly fold keeps the prompt small and the rules durable.
- One click for the other choices fixes the real friction without hiding the suggestion.
- Archive is reversible and matches how I actually clear mail; a delete has no place in a one-click flow.
- Color carries meaning (what will happen) rather than decoration, so it makes the page easier to read, not busier.

**Alternatives considered**
- **Fine-tuning a model on corrections:** too heavy for one person's data, and it doesn't work with Claude through the MCP.
- **A thumbs-up/down button:** asks for extra work, when what I actually did is already the answer.
- **Keeping Trash behind a confirm:** still a delete path, and the confirm is friction on every unimportant email.
- **Restyling the whole page at once:** riskier, and the friction was in Clarify and Messages first.

**Tradeoffs / open questions**
- Kept and changed are judged by the row summary (outcome, project, label, time). A different title or priority is taught separately, by the task-style corrections.
- Item names (sender and subject, cut short) are stored with corrections, in the private store only. They expire after 60 days.
- The reply queue (shown only without Composio) doesn't report verdicts yet.
- Showing the suggested task in Todoist's own task layout is next, once I've shared Todoist's flow.

## 2026-12-11 — Follow-up: personal mail shows the last 14 days

**Problem.** With Promotions and Social left out and no age limit, the personal list still read as
"an absurd amount" of mail. Very little new mail reaches this inbox (about a dozen conversations
in the last month), and the owner doesn't archive, so the 100-conversation cap filled with
un-archived mail up to five months old, mostly LinkedIn job alerts.

**Decision.** The personal search adds `newer_than:14d`:
`in:inbox -category:promotions -category:social newer_than:14d`. Read or unread, newest first,
nothing else filtered. Work and school keep the whole inbox (they're small). The owner chose 14
days over 7 (about 15–20 conversations today versus about 8).

**Reasoning.** A dashboard is for what's current; month-old mail that's still in the inbox is
Gmail's backlog, not today's. A time window keeps "everything that lands in my inbox" honest for
recent mail without asking the owner to archive first. Two weeks covers a missed week plus slack,
which the old 10-day window sometimes cut short.

**Alternatives.** No window, archive the old mail in Gmail (fixes today, fills up again); 7 days
(tighter, but a busy week away would hide mail); unread only (would hide mail the owner read and
still means to answer, which the original design deliberately kept).

**Tradeoffs.** Mail older than two weeks drops off the dashboard even if it still needs an answer;
it's still in Gmail, and Waiting on others covers threads where the owner wrote last.

## 2026-12-11 — Tighter gaps between cards (14px)

**Problem.** The space between the top card, Messages, and the calendar and task cards felt too loose:
20px on Solid and 22px on Glass, which reads as separate floating panels rather than one page.

**Decision.** One gap, 14px, on desktop for both surfaces (the phone spacing it already had). It's
the `--gap` token, so the calendar/tasks gutter and the Settings page tighten with it.

**Reasoning.** Function over polish: the cards hold more of the first screen, and a single value
means switching Solid/Glass no longer changes the layout's rhythm.

**Alternatives.** 18px (the original reference value; barely different from 20); a separate,
smaller gap for the vertical stack only (two tokens to keep in step for little gain).

**Tradeoffs.** Slightly denser; the split handle between the calendar and tasks has a narrower gap
to sit in (its hit area keeps a 24px minimum).

## 2026-12-11 — Settings joins the page rail; one footer on every page (Settings phase 3)

**Problem.** Settings was reachable only from the footer's ⚙ menu, and it had no place in the rail, so it
felt like a side room. Health and Settings each wrote their own copy of the footer, which had already drifted
(no Connections link outside My day).

**Decision.** A gear joins My day and Health in the icon rail, active on Settings. Coming from Health, it
carries `?from=health` so Settings' back link returns there. The footer is one component on all three pages:
the page's own line on the left, then Privacy, Terms, Connections and ⚙. Only My day shows the Connections
health dot and "Refreshed …"; Health and Settings link to Connections without a dot. Google's "Reconnect"
fix now returns to Settings → Connections, where the result shows.

**Reasoning.** A settings page you can't navigate to directly isn't a page. Showing the dot only where the
page actually loaded every source keeps it honest: an "ok" dot on Health would claim reads that didn't happen.

**Alternatives.** Keep Settings off the rail (the ⚙ menu is enough; hides a whole page); a dot on every page
from the last recorded load (could be stale by hours); return to My day after reconnecting (no confirmation
that Google came back).

**Tradeoffs.** The rail has three targets now; the footer's ⚙ quick menu and the rail's gear both reach Settings.

## 2026-12-11 — Service keys entered in Settings → Connections (Settings phase 2)

**Status.** Built 2026-12-11 as proposed, with one change: Composio keys aren't checked before saving (its
MCP endpoint is too heavy for a quick probe), and the form says so; the next page load shows whether they work.

**Problem.** Today every key-based source (Todoist, Hevy, Notion, the AI model, Composio) is set up by
editing `.env.local` and, separately, Vercel's environment settings, then redeploying. Connections can
only list the variable names. A rotated Todoist token means a terminal, a dashboard and a deploy.

**Decision.**
1. **What can be entered:** Todoist token; Hevy key; Notion token + in-tray data source id; the AI model's
   base URL, key and model; Composio key + account ids. Not Google's or FatSecret's app credentials, Redis,
   MCP tokens, or the encryption key itself: infrastructure and sign-in plumbing stay in the environment.
2. **The environment wins.** A variable set in the environment shows "Set by the environment" and no form,
   so the deployment's config is never silently overridden.
3. **Write-only.** A saved key never comes back to the browser, not even masked: the row says "Saved in
   Settings · Dec 11" with Replace and Remove. Remove asks to confirm (an undo would mean holding the key).
4. **Checked before it's kept.** Saving makes one read-only call with the new key (Todoist projects, Hevy
   workout count, Notion data source, model list). A key that fails isn't stored;
   the reason shows in the row.
5. **Stored encrypted.** AES-256-GCM, like the FatSecret diary tokens, under a new `DASHBOARD_SECRETS_KEY`
   (32 random bytes) that lives only in the environment. Redis on Vercel (`dashboard:keys`), the gitignored
   `.data/keys.json` locally. No secrets key → the forms don't appear.
6. **Fails closed off localhost.** On Vercel the route also needs `DASHBOARD_KEYS_IN_UI=true`, so the public
   demo can never accept a key. The route uses `rejectCrossSite`, requires an Origin, and is refused in
   privacy mode. Keys never reach logs, the MCP, `SourceIssue` text or the page's data.
7. **How the app reads them.** `config`'s key fields become getters: environment first, then the decrypted
   store, loaded once per server instance at startup (`instrumentation.ts`) and reloaded on save; other
   warm instances check a version stamp at most once a minute.

**Reasoning.** Function first: rotating or adding a key should take one paste, where the problem shows.
Keeping the environment authoritative and the store write-only limits what a stolen browser session gets.
A key can be replaced through the page, never read back out of it.

**Alternatives.** Push to Vercel's env API (needs a Vercel token with project write: far more power than
the keys themselves, and a redeploy); keep env-only and improve the copy instructions (phase 1 already did);
store unencrypted in Redis (a Redis leak becomes every key).

**Tradeoffs.** A second place a key can live, so Connections must say which one is in use. Anyone who can
open the private deployment can replace a key (Vercel Auth is the gate, as for every write). One more env
var to set once (`DASHBOARD_SECRETS_KEY`).

## 2026-12-11 — One confirm dialog for actions that can't be undone (Settings phase 4)

**Problem.** Settings asked "are you sure?" in three different ways: an inline box for Disconnect Google, another
inline box for removing a saved key, and nothing at all for Disconnect Claude chat, which revokes its access at once.
Inline boxes also pushed the rows around and didn't keep focus inside.

**Decision.** `ConfirmDialog`: a native modal `<dialog>` with a title, one or two sentences on what happens, Cancel and a
red action. Focus starts on Cancel (Enter never destroys anything), Escape or a click outside cancels, focus returns to
the button that opened it. It stays open while the action runs and shows a failure inside itself; it closes only
once the server says done. Used for Disconnect Google, Disconnect Claude chat and removing a saved key.

**Reasoning.** Only actions that undo can't reverse get a dialog; everything else keeps the dashboard's rule of acting
at once with Undo. A native dialog brings focus containment and the top layer for free, and inherits the page's theme
tokens because it renders inside `.morning`.

**Alternatives.** Keep the inline confirms (no focus trap, layout shift); `window.confirm` (unstyled, can't show an
error or a busy state); a confirm built on `Popover` (anchored, not modal: easy to click past).

**Tradeoffs.** One more click-path to keep consistent; future irreversible actions should reuse it rather than grow
their own.

## 2026-12-11 — ⌘K: jump to any page or setting, or set a choice in place (Settings phase 5)

**Problem.** Settings now has seven sections and ~30 settings. Finding "where is wind down?" means guessing a section;
flipping the theme for a minute means opening ⚙ or Settings and clicking through.

**Decision.** ⌘K / Ctrl+K on My day, Health and Settings (and "Search settings… ⌘K" in the ⚙ menu) opens one search
box. With nothing typed it lists the pages and sections; typing matches pages, sections, settings (by name, section
and description) and each choice's values. Enter on a setting opens its section, scrolls to the row, focuses it and
highlights it for two seconds. Enter on a value ("dark" → Theme: Dark) sets it at once with Undo. The list is built
from `settings-registry.ts`, so a new setting appears without touching the menu (`lib/command-menu.ts`, tested).

**Reasoning.** Function first: the fastest path to any setting is typing its name. Setting values in place covers
the common "just switch it" case, and Undo keeps it safe. Building from the registry means one source of truth.

**Alternatives.** A search box on the Settings page only (doesn't help from My day); settings only, no values (one
more click for the most common use); actions on tasks and events too (a bigger product question; this stays a settings
and navigation menu).

**Tradeoffs.** ⌘K takes over the browser's own shortcut on these pages (Ctrl+K focuses the address bar's search in
some browsers). Hour settings and the custom ones (alerts, split) only navigate; they need their own controls.

## 2026-12-10 — Clarify: readable email text, and AI failures say so

**Problem.** Testing Clarify on real mail showed three things. Some senders put HTML inside the "plain text"
part, so Clarify showed raw markup. When the AI service failed (that day it redirected to an outage page),
Clarify set a flag and showed an empty form with no reason, which broke "nothing fails quietly". And to-do
previews kept HTML entities and long runs of invisible padding, wasting the model's input budget. A
misnamed to-do label also looked exactly like an empty inbox.

**Decision.** `mail-text.ts` detects HTML posing as plain text and converts it (`looksLikeHtml`,
`partsToText`), strips invisible padding and decodes common entities (`cleanSnippet`, `htmlToText`); the
full-message view benefits too. A failed suggestion keeps its reason and shows it on the open item ("No
suggestion: … You can still sort it by hand.") with **Try again**, which re-asks only the rows that never got
one. A to-do label that doesn't exist throws `MissingLabelError` (`lib/todo-label.ts`), shown as an issue
naming the setting to change and the closest existing label.

**Reasoning.** Clarify is a weekly sorting session; an empty form with no explanation makes the user doubt
the whole list. Saying why, and offering a retry that doesn't redo good work, keeps the session moving.

**Alternatives.** Hiding failed rows until the AI is back (hides work that can be done by hand); retrying
automatically (hammers a service that's down).

**Tradeoffs.** The HTML check is a heuristic; a plain-text email that discusses markup could be converted.

## 2026-12-10 — Privacy mode: the page stays up, the details don't

**Problem** — Sharing my screen, or leaving the dashboard up in public, shows every meeting title, task, sender
and email preview. Closing the tab loses the one thing the page is for: what's next and how much is left.

**Decision** — A privacy mode (⚙ Privacy, ⇧P, `?privacy=on`). The server redacts the data before rendering
(`lib/privacy.ts`): events become "Busy" blocks with their times and colors, tasks become "Task" rows that keep
their P1–P4 rings, due times, deadlines and overdue marks, and messages keep only their channel and count.
The AI day note becomes a count ("2 events still ahead and 5 tasks today"), Health shows three counts, and a
Focus session's tab title says "Focus". Everything that would load or write details stays shut: event and task
popovers, the task menu, drag-to-calendar, Add task, Ramble, Clarify, the day review, the reply queue, Waiting
on and full messages. Their API routes also answer 423 while the cookie (or the page's `?privacy=on`) says
privacy is on. A quiet "Private · Show details" badge sits top right; ⇧P or that button turns it off.

**Reasoning** — Redacting the data, not the pixels: a blur still ships the text to the browser, where view-source,
a screenshot tool, a slow repaint or a screen reader finds it. With the names never sent, nothing can leak by
accident. Keeping times, colors and counts keeps the page useful: I can still see I'm busy until 7 and have five
tasks, one urgent. View-only beats half-working: an editor opened on a redacted task would save "Task" back to
Todoist, and a dragged task would create a calendar event called "Task".

**Alternatives considered** — CSS blur or hover-to-reveal: fast to build, but the text is in the DOM and one
hover on a shared screen shows it. Hiding cards entirely: loses the shape of the day, which was the point.
Showing event kinds ("Meeting", "Personal") instead of "Busy": `kind` is a guess from the title, so it can be
wrong and still says something; "Busy" is what Google shows people without access. ⇧P because Todoist's own
keys and Clarify's plain letters don't use it, and it never fires inside a text field.

**Tradeoffs / open questions** — Events at the exact same times get "Busy" and "Busy 2" so a real double booking
still reads as a conflict. Turning it on reloads from the server, so the page is blurred for a moment in between.
The city in the weather line and my first name in the greeting stay. Completing a task with its checkbox still
works, since it needs only the id. The Dashboard MCP isn't affected: it's for Claude, not a screen.

## 2026-12-10 — Claude is the main AI, the `LLM_*` model the backup

**Problem** — Claude fills suggestions through the MCP a few times a day, but the page filled any gap with
the backup model on the next render. Whenever the backup model was up, it answered nearly everything first, and Claude only
saw what was still empty: the backup had become the main AI.

**Decision** — Suggestions record who made them. The backup model still fills anything new at once, but can never
overwrite one of Claude's, and Claude's next run treats the backup model's answers as pending and replaces them.

**Reasoning** — Nothing waits hours for a scheduled run, and every suggestion ends up Claude's within a run.
If Claude's run doesn't happen (computer asleep, dev server off), the backup model's answers simply stay.

**Alternatives considered** — Hold the backup model back for a few hours so Claude goes first: items would sit empty
between runs. Turn the backup model off: nothing when the scheduled run can't reach the dashboard. Call Claude from the
page through the API: a separate key and bill, still open as a later option.

**Tradeoffs / open questions** — Claude can redo a suggestion you already saw, so a Clarify item may read
differently on a later visit. The scheduled run is local, so production gets Claude's answers only while this
computer runs the dev server.

## 2026-12-10 — The calendar / tasks split is adjustable, from a hidden handle

**Problem.** The calendar and task cards were fixed at 1.5fr / 1fr. The task list often felt
cramped (long titles and "Project / Section" truncating), while the calendar rarely needed its
extra width. The owner asked for a control that's "a little more on the hidden side, so it
doesn't get in the way, only there if you want it."

**Decision.** A drag handle in the gap between the two cards (`SplitColumns`). It draws nothing
until you hover it (after a short delay, so passing the mouse across doesn't flash it) or focus it
by keyboard; then it's a thin accent line and a col-resize cursor. Drag to resize, arrow keys move
2% (Shift or Page keys 10%, Home/End to the limits), and double-click or Enter resets. It's a
`role="separator"` with `aria-valuenow`, labeled for screen readers. The calendar keeps 35–70% of
the row, so neither card gets too narrow. The choice is a setting (`split`, the calendar's share
in percent) in the `dashboard_prefs` cookie, so the server renders the saved width with no jump
after load; `?split=` overrides it like the other settings. When the cards stack on narrow
screens, there's no handle. The default moves from 1.5 / 1 (60%) to 1.3 / 1 (56%), a little more
room for tasks.

**Reasoning.** Direct manipulation in the place it affects beats a ⚙ setting nobody finds, and
hiding it until hover keeps the page as quiet as before. The hit strip is the gap plus 4px into
each card, at least 24px wide, and the full height of the row. The 44px strip first planned would
have covered the calendar's own scrollbar and come within 1px of the task card's first button.
A full-height strip of 24–30px meets the 24px minimum target size (WCAG 2.2 AA) without taking
clicks or scrolls from the cards. Percent, not pixels, so the split holds when the window resizes.
Saving to the cookie rather than localStorage is what lets the server draw the right width first.

**Alternatives.** A ⚙ setting with presets (findable only by people who already know it's there,
and indirect); a visible grabber icon in the gap (permanent chrome for a rare action); pixel widths
(break when the window changes size); localStorage (the page would draw the default, then jump).

**Tradeoffs.** A hidden control can't be discovered by looking. The tooltip and cursor help once
you're near it, and the default now leans toward tasks, so most people won't need it. The split is
per browser, like the other cookie settings. Leaving it at 56% changes the layout slightly for
anyone who never touches it.

## 2026-12-10 — Messages shows the whole inbox; the "needs a reply" curation is reversed

**Problem.** Since Phase 4 the personal inbox was curated to "needs a reply": the Gmail search
skipped Promotions and Social and anything older than 10 days, then `gmail.ts` dropped every
message with an unsubscribe header that Gmail hadn't marked Important, plus bots and bounces, and
kept 20. Work and school mail through Composio did the same, more strictly (all of Updates and
Forums, and any no-reply or notifications sender). On 2026-12-09 the owner saw plenty of mail in
Gmail and almost none on the dashboard. Checked against the live inbox: about 100 threads had
arrived in three days, 13 got past the search, and only one or two survived the filter. The
dashboard was working as designed; the design hid what the owner wanted to see. In their words:
"Whatever is in the inbox should land in what I see for messages."

**Decision.** Messages shows every conversation in each inbox (personal, work and school), read or
unread, promotional or not, newest first, one row per conversation (its newest message). The search
is plain `in:inbox` (`GMAIL_QUERY` can still narrow it). The bulk checks stay, but only as a `bulk`
flag on the row: it still shows, and background AI triage skips it. Limits are about volume, not
choice: the newest 100 personal conversations, the newest 50 messages from each Composio inbox
(larger answers come back from Composio as a `data_preview`, which is an error), and Gmail metadata
reads ten at a time (40 in parallel had already tripped Gmail's per-user limit once). The MCP's
`get_focus` keeps an urgency-first order; it's picking what to act on, not listing the inbox.
Waiting on others, Clarify, Later / Mark read and "never send" are unchanged.

**Reasoning.** A curated list is only useful if the owner trusts what it leaves out. Here it left
out nearly everything, so the dashboard couldn't replace a look at Gmail. Newest first is how
every inbox reads, and it's what makes "is that email here?" easy to answer. Keeping the classifier
as a flag means the AI budget stays where it was: promotions and newsletters were never going to
get a useful suggestion, and triaging 100+ of them would have used the 60-calls-an-hour cap on
noise.

**Alternatives.** Keep the filter and show "N filtered" with a way to open them (keeps the curation
but still hides mail by default, which is what the owner rejected). Loosen the filter (let Updates
or Important through), which keeps the same trust problem at a different threshold. Triage
everything (around 13 model calls for the first personal fill alone, and most of it on mail that
needs nothing). Read the whole inbox with no cap (an inbox that's never archived holds thousands,
and every read is a Gmail call on page render).

**Tradeoffs.** The list is long and mostly promotions on a typical day; the urgent row no longer
floats to the top, so the AI line and the channel chips do more of the work. Past the 100 / 50 caps
the rest is in Gmail. Bulk rows have no AI line. Each render now reads up to 100 message headers
instead of 40 (cached 90 seconds, read ten at a time), so a cold load is a little slower.

## 2026-12-10 — Follow-up: personal mail leaves out Gmail's Promotions and Social tabs

**Problem.** With the whole inbox showing, the personal list filled with what Gmail had already
sorted into the Promotions and Social tabs: retailers, LinkedIn, sales. The owner never sees those
in their own inbox and didn't want them here either. In their words, they want "anything that makes
it past those and actually lands in my inbox."

**Decision.** The personal search is `in:inbox -category:promotions -category:social`. That's Gmail's
own sorting, nothing of the dashboard's: everything else in the inbox still shows, read or unread,
any age, newest first, with no unsubscribe-header or sender checks hiding rows (those stay a `bulk`
flag for AI triage only). Work and school mail through Composio keep the whole inbox, since the
owner rarely gets junk there.

**Reasoning.** The rule is now "what Gmail shows me in my inbox", which the owner can predict
without knowing the dashboard's logic. Gmail's tab sorting is already trained on their mail;
re-deriving it from headers (the old curation) hid far more. Checked against the live inbox: no
mail had the Primary label in 60 days, and the rest is all labeled Updates. So the owner's Gmail
evidently shows Updates in Primary (only the Promotions and Social tabs are on), which is why
Updates stays in. `category:primary` would have shown nothing.

**Alternatives.** `category:primary` (empty for this account, for the reason above); also leaving out
Updates and Forums (would hide GitHub, bank and appointment mail the owner sees in Primary); the
same filter for work and school (unneeded, and those inboxes are small).

**Tradeoffs.** If the owner later turns on Gmail's Updates tab, that mail will still show here;
adding `-category:updates` to `GMAIL_QUERY` follows it. Mail Gmail sorts into Promotions by mistake
won't show, just as in Gmail's own Primary view.

## 2026-12-10 — Filled buttons darken toward the ink on hover; labels on fills use `--surface`

**Problem.** Hovering "Reply in Gmail" or "Reply in Slack" in Messages wiped out the label: 1.02:1
in clay, 1.11:1 in dark. Each filled button took its color from its own class, but the generic
`.rq__btn:hover` is more specific and swapped the background to `--surface-2`, the same color the
label is drawn in. The other filled buttons got their hover from `filter: brightness(1.06–1.08)`,
which lightens the fill under a white label in light. A related default-state error: Done (task
editor), Join (event editor), Delete (event editor) and the task menu's danger button drew `#fff`
on `--accent`, `--negative` or `--todo-p1`. Dark lightens those colors, so the labels sat between
2.1:1 and 3.1:1.

**Decision.** One rule for filled buttons. The fill and its label are custom properties
(`--btn-fill`, `--btn-ink`, `--btn-line`), and hover sets `--btn-fill-hover`, which is
`color-mix(--btn-fill 86%, --ink)`. The fill moves toward the ink: darker in light, lighter in dark.
The label is always `--surface`, so contrast only rises on hover: daylight 5.35 → 6.21, clay
5.67 → 6.48, dark 8.21 → 8.80. Every label on a filled color is `--surface`, never `#fff`. Health's
buttons follow the same idea with a plain `--surface-2` background. Their `brightness(.94)` also
overrode the primary and quiet variants' `filter: none`, because it came later in the file. Dark
`--ink-faint` moves from #857F73 to #908A7E: it was 4.37:1 on surface and 3.98:1 on surface-2. It's
now 5.07 and 4.62, the same as light's 5.15 and 4.52, and it still reads below `--ink-soft`. The
conflict list's hover darkens the row's edge instead of deepening the event tint under the accent
"Edit" label (4.4:1 in daylight).

**Reasoning.** Hover should never move the background toward the label's color, and a fixed
`#fff` can't work in a theme whose accent is light. Mixing toward `--ink` is right in every
palette without per-palette values, so clay and dark need no counterparts. Glass needs none
either: it only swaps `--surface-2` and `--line`.

**Alternatives.** A per-button `:hover` override for Gmail and Slack, which fixes two buttons and
leaves the pattern in place. Keep `brightness()` but flip its direction per theme, which needs a
value for each palette and still moves the label. An outline-only hover, which changes the
page's hover language.

**Tradeoffs.** Hovered fills look a little heavier in light and a little paler in dark than
before. Dark's faint text is slightly brighter everywhere, which slightly narrows the gap between
faint and soft text.

## 2026-12-09 — Clarify leads with the suggestion: Accept or Change

**Problem / trigger** — The owner found Clarify "pretty unfriendly": hard to make sense of and hard to move
through. An audit found four problems, and the owner confirmed all four bothered them. (1) Too many
choices at once: actions sat in three places (the AI's small "Do that", Task/Event/File tabs, and a
row of six buttons at the bottom), so nothing said which to press. (2) The AI's proposal was a small
grey line ("Looks like: An event"), and it wasn't clear what a click would actually change. (3) List
rows were shorthand ("→ Event · Sun 3pm · Lab · clashes · +1 task") beside checkboxes that were
greyed out with no reason. (4) The full form was always open and scrolled inside a fixed-height
card, inside a page that also scrolls.

**Decision** — suggestion first:
- **One sentence, two buttons.** Each item opens to a "Suggested" card: a headline in plain words
  ("Put it on the calendar", "Waiting on the landlord"), the new title, its facts as small chips
  (date and time, calendar, project, deadline, estimate), any extra tasks or events it makes, the
  clash warning and the AI's reason. Then **Accept**, labelled with what it does ("Add to calendar",
  "Move to Someday", "Trash it…"), and **Change**. A line under the facts says what happens to the
  original ("Takes the email off your to-do label", "Deletes the task in Todoist").
- **Can't be accepted yet? Say why.** If a suggestion is missing something (a task without a
  project, an event without a time), Accept becomes "Fill in the rest", with the reason ("Pick a
  project first."). A question from the model still comes first, above its best guess.
- **One "What is it?" choice.** Change (or no suggestion at all) opens one row of choices that
  holds every outcome: Task, Event, Reply, File / Keep in Notion, Waiting on, Someday, Already done,
  Trash. Each choice shows its own fields and one button. "Use the suggestion" goes back and resets
  the form to what was suggested, so Accept never saves edits the card doesn't show. Rarely used task
  fields (estimate, labels) fold under "Time estimate and labels". "Also make" now sits above the
  button it goes with.
- **Rows in words.** Title first; under it the source ("Todoist Inbox", "Work email", "Notion
  note") and the status: "✓ Task in Home / Admin" when it's ready to accept as is, "● Needs your
  answer" when the model asked something, otherwise the plain summary.
- **Batch is one button.** The per-row checkboxes and "Tick all ready" are gone. "Accept all ready
  (N)" asks once, inline ("Accept 7 suggestions as they are? One undo takes them all back."), and
  accepts exactly the ✓ rows. Same readiness rules as before (`batchReady`).
- **No scroll box inside the card.** The open item grows with its content and the page scrolls.
  The queue stays in view beside it (sticky) on wide screens and sits above it on phones. A long
  email or note shows its first lines and "Show the whole email".
- **Navigation is separate from deciding.** The bottom row is only Later and Skip →, with a key hint
  (A accept · C change · J / K to move). X (tick) is gone with the checkboxes.

**Reasoning** — Clarify is a decision you make dozens of times in a row. With good suggestions, the
fast path should be read one sentence and press one button, and that button should name its effect
(recognition over recall; no surprise writes). Putting every outcome in one choice gives one way to
decide instead of three. The form is still all there, one click away, which follows progressive
disclosure without hiding power. Words beat shorthand in the list because the list is how you scan
what's left.

**Alternatives considered** — *Same layout, cleaned up* (bigger suggestion, grouped buttons): less
change, but it keeps the form always open, which was the main source of length and noise. *Focus
mode* (one item, no list): calmer, but it loses the overview of what's left and the "pick any order"
that the list gives. For batch: *keep ticks but explain them*, which keeps a control few rows ever
need; *drop batch*, which slows down the case where the AI already got most of them right.

**Tradeoffs / open questions** — Accept for an email task or event still finishes the source (clears
the label, sorts the note) in the same click, as before; the fate line is how that's made visible.
Changing a suggestion is now two clicks (Change, then the field) instead of one. Keyboard: A and C
are new; X is gone.

## 2026-12-09 — The AI learns how I write tasks

**Problem / trigger** — AI task suggestions (Clarify, Ramble, Task Assist, email → task) used
generic rules, so they didn't sound like me or land in the right project. I fixed the same
things by hand again and again.

**Decision**
- I scanned my own Todoist: 799 tasks, 86 open and 713 completed since March. The habits it
  showed became a "how I make tasks" profile of rules, a priority habit and real examples. I
  confirmed the open calls myself:
  - action-first titles in my own words;
  - mostly P4, with P1 only for real deadlines;
  - waits worded as "I'm waiting on <who> to <what>" in Waiting On.
- Every AI prompt that writes a task adds the profile. Prompts that don't use P1–P4 get it
  without the priority part.
- Learning from my edits: when I save a Clarify task with a different title, project or
  priority than suggested, the change is kept as a correction (newest 30). Prompts show
  corrections before examples, so recent fixes win.
- A Clarify "waiting" now also renames the task in that style, and undo restores the old name.
- The profile is plain text I can edit (`npm run task:profile pull`, edit, `push`). A scheduled
  Claude run rebuilds it from a fresh scan (`npm run task:profile mine`).
- Stored privately (Redis or `.data/`), never in the repo or on the public demo.

**Reasoning** — Few-shot rules from my real tasks are cheap and transparent. Corrections teach
exactly where the AI went wrong. Fine-tuning a model would be opaque and isn't possible with the
hosted models anyway.

**Alternatives considered** — Learning from every task I create (too noisy, since most never went
through a suggestion). Sending raw task history in every prompt (too long for the input cap,
and it leaks more than needed).

**Tradeoffs / open questions** — The block takes about a quarter of the 12k input cap, so email
bodies in a Clarify batch get a bit less room. Rules stay as good as the last rebuild, and
corrections only come from Clarify for now.

## 2026-12-09 — Claude makes the AI suggestions, through the dashboard's MCP

**Problem / trigger** — Every AI suggestion (Clarify, email triage, Waiting on nudges) came from
a campus chat API. When it went down, Clarify had no suggestions and the reply queue no "AI" lines.
Claude already reads the dashboard through its MCP, so it could do this work instead.

**Decision**
- Two MCP tools, for local callers only: `get_ai_work` hands out what still has no suggestion
  (Clarify items, reply-queue emails and messages, Waiting on threads), each batch with the exact
  prompt the dashboard's own model would get. `save_ai_suggestions` takes Claude's JSON back.
- A save goes through the same parser as the model's output (`parseClarify`, `parseTriage`,
  `parseNudge`), may only name items waiting right now, and re-reads their text on the server.
  What passes goes into the store the page already reads (`triage-store`, 3 days).
- Clarify entries are kept raw and checked again when served, against today's projects, labels
  and date, so a stale suggestion can't name a deleted project or a past day.
- `/api/clarify/suggest` serves kept suggestions first and calls the model only for the rest. If
  the model fails, the kept ones still come back, with the failure listed. Its own answers are
  kept too, so one item isn't paid for twice. Answers to a question always go to the model.
- Saving needs no task-write switch: it writes only to the dashboard's own store, never to
  Todoist, Gmail, the calendar or Notion. Every real change is still a click.

**Reasoning** — Reusing the prompts and parsers means Claude's suggestions meet the same bar as
the model's, with no second format to maintain. The dashboard decides what counts as valid,
whichever AI wrote it.

**Alternatives considered** — Calling the Anthropic API from the server (planned next, as the
live fallback for questions and anything not yet filled). Letting Claude write to Todoist
directly through the task tools: rejected, because suggestions should wait for a click.

**Tradeoffs / open questions** — Suggestions are only as fresh as the last Claude run, so a
scheduled run is part of this. A question asked in Clarify still needs a live model.

## 2026-12-09 — Glass gets its own opacity; Solid means every card is solid

**Problem.** ⚙ Card opacity only appeared with Solid surfaces, so on Glass there was no way to
change how see-through the cards were. And on Solid the top card stayed see-through (62% + blur
over the sky), so a page set to "Solid" still had a glassy header.

**Decision.** One ⚙ Card opacity control, shown for both surfaces, with a separate value and
default for each. Glass offers Clear · Frosted (default, Glass as designed) · Milky · Solid; Solid
keeps Solid · Subtle (default, 97%) · Sheer · Frosted. On both, every card follows it, the top card
too. The top card still draws its own sun, clouds and stars; only the page behind stops showing
through. Glass works by overriding `--glass-fill` on `.morning`, so the blur, edges and the
popovers' stronger fill are untouched. Glass's own steps show whatever the Background setting is,
since Glass always has a backdrop to see.

**Reasoning.** "Solid" should mean solid; a glassy header broke that promise. Glass needs a
different scale (its fills are gradients and its default is far lighter than Solid's), and keeping
the two values apart means switching surfaces doesn't carry one surface's pick into the other.

**Alternatives.** One shared value for both surfaces (a Solid 97% would make Glass nearly opaque
on switching, or a Glass default would make Solid see-through); a slider (fiddly, and the glass
gradient doesn't map to a single percentage); leaving the top card as its own exception.

**Tradeoffs.** The top card on Solid loses the sky showing through behind it; its built-in scene
keeps it scenic. Two stored values for one control is a little more state to explain.

## 2026-12-09 — The date shows once, in the top card

**Problem.** The calendar's heading read "Today · Wednesday, December 9" right under the top card,
which already opens with the same date. Two dates a few lines apart is noise, and the calendar's copy
took room from the Now/Next readout beside it.

**Decision.** The calendar heading is just "Today"; the date lives only in the top card (One card,
Simple, Brief and Classic all show it). The Google look already hid the calendar's copy.

**Reasoning.** The top card is the page's header and is always shown; "Today" already says which
day the calendar is. The freed space goes to the next event's name.

**Alternatives.** Drop the date from the top card instead (it anchors the greeting, and Ambient
reuses that line); keep both (redundant).

**Tradeoffs.** Scrolled past the top card, the calendar no longer names the date, only "Today".

## 2026-12-09 — On Solid the top card is plain; the calendar's Next readout gets its own line

**Problem.** With Solid surfaces and solid cards, the top card still looked like glass: its own
scene (a sky wash, sun glow and clouds) drew inside it, so it never matched the plain cards below.
Separately, with the date gone from the calendar heading, the Next readout ran straight on from
"Today" at a smaller size, in three shades of gray ("Next · name · in 1h 44m"), so it read as a
broken heading rather than a piece of information, and it only said how soon, not when.

**Decision.** On Solid, the top card's own scene (and the classic greeting and weather cards')
is hidden: every card is the same plain surface. Glass keeps the scenes. The calendar heading is
"Today" with Now on the right; the readout moves to its own line underneath, as one clickable unit:
the event's color bar, a quiet "Next"/"Now" label, the name as the one focal point, then the clock
time before the countdown ("2:45pm · in 1h 44m", "until 3:45pm · 40 min left"). Clicking it
scrolls the calendar to the event and makes its block pulse for two seconds; the block itself
still opens the details. A × hides the line for that event only, in this browser, with undo;
the next event brings the line back.

**Reasoning.** "Solid" should look solid. For the readout: hierarchy (the heading stands alone,
the status sits under it), proximity and common region (label, name and time grouped on a tinted
line, separate from the title), and recognition over recall (a clock time you can plan around,
plus the countdown for urgency). The color bar reuses the calendar's own marker, so the readout
visibly points at that event.

**Alternatives.** Clicking opens the event's details (it hides the calendar, so you lose where it
sits in the day); × hides the line for the rest of the day or for good (then a surprise meeting
has no readout; a setting would be the place for "never"). Keep the top card's scene on Solid at
low strength (still not solid); a pill on the heading row (crowds "Today" and the Now button and truncates sooner); countdown only (what it
was); clock time only (loses the urgency).

**Tradeoffs.** On Solid the top card loses its weather animation (Glass still has it). The readout
takes one extra line of height in the calendar card.

## 2026-12-08 — "That's the day" is all or nothing

**Problem.** The calendar's end-of-day scene appeared at nightfall or the wind-down hour,
whichever came first, underneath whatever hours were still on the calendar. With an event still
ahead it covered part of the card: half hours, half scene, with neither doing its job. It only
took the whole card once nothing was left today.

**Decision.** Two states only. Once it's evening (`eveningFrom`: nightfall or wind-down) *and*
nothing timed on today's calendar is still ahead or under way, the scene fills the whole calendar
card and the hours go. Otherwise the hours show with no scene at all. The rule is one pure
function, `endOfDayShown()` in `lib/day-part.ts`. Any timed event counts, a "free" one too, since
it's still drawn; day-long markers don't. An empty day shows the scene once it's evening. A quiet
"Today's hours" link in the scene (or a firm pull up) brings the hours back, opening on the now
line without the scene; "Now" returns to the scene. `?now=` previews now hold the calendar at that
hour too, so each state can be checked.

**Reasoning.** The scene answers "is there anything left?" — it shouldn't appear while the answer
is yes. Half a scene just took space away from the hours that still mattered. Keeping the evening
gate means finishing a 3pm meeting doesn't end the day.

**Alternatives.** Show the scene as soon as the last event ends (too early on a light afternoon);
keep the partial scene but shrink it (still neither state); drop the way back to the hours (makes
it hard to add or check an evening event once the day is "done").

**Tradeoffs.** An evening with one late event shows plain hours until it ends, then switches. A
"free" placeholder late in the evening also holds the scene off.

## 2026-12-08 — One opacity for every working card, with a setting

**Problem.** The Todoist task card looked more see-through than the calendar. Both use the same
card background, but it was 97% only while a sky theme had a time of day. At night (sky themes
drop their palette) and with the Plain sky every card fell back to the original 60% + blur, and the
night sky's bright corner sits top-right, right behind the mostly empty task card, while the
calendar's grid, blocks and scene art cover most of its own area.

**Decision.** ⚙ **Card opacity** (`settings.cardOpacity`, `?opacity=`, `data-cards` on
`.morning`): four named steps, Solid (100%), Subtle (97%, default), Sheer (85%, blurred behind)
and Frosted (60%, blurred: the old night look). One rule at the end of `globals.css` applies it to
every working card over the page scene, day and night. The top card keeps its own see-through
look, since it carries its own scene. Shown only with Solid surfaces, the Scene background and
Motion on: Glass has its own surface tokens, and without the scene there's nothing to see through.
`prefers-reduced-transparency` / `prefers-contrast: more` always get solid cards.

**Reasoning.** Working cards are for reading; they should match each other at any hour. Named
steps are easier to pick and compare than a slider, and each step was checked for readable text
in light, clay and dark, clean and cards. Colors come from `--surface`, so the clay palette needs
no separate value.

**Alternatives.** A free slider (fiddly, and most values look the same); fixing only night
(leaves no way back to the frosted look someone might like); applying it to Glass too (Glass's
blur and tint tokens are a separate design).

**Tradeoffs.** Night now defaults to 97% instead of 60%, so stars and meteors no longer show
through the cards unless Frosted or Sheer is picked.

## 2026-12-07 — Clarify reads the Notion in-tray, through Notion's own token

**Problem / trigger** — Quick thoughts land in Notion's in-tray (Home → In-tray), not only in
Todoist or Gmail. They sat there because sorting them meant a separate trip into Notion. The
Saturday session should cover every inbox.

**Decision**
- The in-tray is the Notes database where Status is Inbox (it was never a database of its own:
  Home shows a filtered view of Notes). Clarify lists those notes, oldest first, next to Inbox
  tasks and to-do mail, with a "Notion" tab and an Open in Notion link.
- A note becomes a task or an event (the note is then marked Sorted), is **kept in Notion** (Sorted,
  with a Type and a Project, which is what Notes' own description asks for), is done (Sorted), or
  goes to Notion's trash. Never a reply, waiting or someday: those are Todoist moves for a task
  that already exists. Every write has an undo that puts the note back in the in-tray as it was,
  type and project included; a trashed note comes back from Notion's trash.
- It connects with a **Notion internal integration token** (`NOTION_TOKEN`), not Composio, and the
  in-tray is named by its data source id (`NOTION_INTRAY_SOURCE`). Share only Notes and Projects
  with the integration, and it can see nothing else.
- Every call passes an allowlist (`assertNotionAllowed`): read the database and pages, update a
  page's properties or trash flag. Nothing creates, moves or deletes pages, or edits what's written
  in them. A page id from the browser is only acted on after its parent is checked against the
  in-tray. Types and projects must be the in-tray's own. Property names come from the schema.

**Reasoning** — Composio is how the dashboard reaches accounts it can't connect directly (work and
school). Notion is personal, and its token can be limited to exactly the shared databases, the
tightest permission available. It also skips a middleman that sees note text and the response
truncation Composio has. Keeping a note in Notion is the main outcome for writing and ideas, so
it's a first-class outcome rather than "Done".

**Alternatives considered** — Composio's Notion toolkit (no new secret, but a third party in the
path and broader page access). Archiving a note after it became a task (loses the writing; Sorted
keeps it and still clears the in-tray). Discovering the in-tray by searching for its name (fragile
when a view, not a database, has the name).

**Tradeoffs / open questions** — One more secret to keep in sync locally and in Vercel. The note's
text is read only when it's opened or suggested (first 100 blocks, text only); images and embeds
aren't shown. The Connections panel doesn't list Notion yet.

## 2026-12-07 — Clarify session polish: Later, and a summary at the end

**Problem / trigger** — A weekly session hits items that can't be decided today: waiting on a
fact, or too big to think about now. Next only skipped an item for the rest of the visit. At the
end, "All clear" said nothing about what the session had done.

**Decision**
- **Later** (button, or the L key) puts the item off until tomorrow, in this browser only
  (localStorage `dashboard_clarify_later`, at most 200 entries). Nothing changes in Todoist or
  Gmail, and Undo brings it straight back. Put-off items drop out of the counts, and the end screen
  says how many are waiting until tomorrow.
- The end screen sums up the session: "5 clarified. All clear.", then what the items became,
  grouped ("2× Task added, email cleared", "1× Moved to Someday"). Undoing an item takes it off the
  tally.

**Reasoning** — "Come back later" should cost nothing and leave no trace in the real tools. A
date-stamped note in Todoist would be another thing to clean up. The summary is the closure a
weekly review needs, built from the same toast texts so it can't disagree with what happened.

**Alternatives considered** — Snoozing in Todoist by giving the task a date (it would leave the
Inbox, which is the opposite of "not decided yet"). Syncing Later across devices through Redis
(not worth a store for a one-day hide). A summary that lists every item by name (long, and the
undo toasts already showed each one).

**Tradeoffs / open questions** — Later is per browser: an item put off on the laptop still shows
on the phone.

## 2026-12-07 — The Saturday batch starts as a read-only MCP tool

**Problem / trigger** — The weekly review is easier as one conversation: "here's everything in my
inboxes, what is each thing?" Clarify proposes in small batches inside the page, but there was no
way to hand Claude the whole queue at once.

**Decision**
- Add `get_clarify_queue` to the dashboard's MCP server. It returns every Inbox task and every
  to-do-labeled email (personal, work and school), oldest and most pressing first, each with up to
  400 characters of text.
- The answer also carries the project names and a `how` note. The note asks for proposals in
  Clarify's own outcomes, so they can be applied there.
- The tool is read-only and offered to Claude chat too. Applying still happens in the dashboard's
  Clarify, where every field is validated, or through the existing Todoist write tools where those
  are on.
- Clarify's list route and the tool share one loader (`lib/clarify-queue.ts`), so both see the same
  queue and the same failures.

**Reasoning** — Claude chat already reasons over the whole batch well, so this needs no server-side
model call, no cron, and no new place where writes happen. A scheduled job can come later if the
manual Saturday chat proves too much.

**Alternatives considered** — A cron that pre-computes proposals into Redis (more moving parts,
stores model output about mail, and nobody reads it until Saturday anyway). A write tool that
applies proposals (applying belongs where the person sees each one).

**Tradeoffs / open questions** — Claude's proposals in chat aren't carried into the page; the owner
re-applies them in Clarify, which proposes the same things in its own batches.

## 2026-12-07 — Clarify covers work and school to-do mail, read-mostly

**Problem / trigger** — The weekly session left out two inboxes. Mail marked to-do in the work
(a student group) and school accounts lives in Gmail accounts the dashboard reaches only through Composio,
whose key can also send, draft and delete.

**Decision**
- Clarify lists conversations under the to-do label in those inboxes too, marked "Work email" or
  "School email". By default the label has the personal one's name; `COMPOSIO_WORK_TODO_LABEL` and
  `COMPOSIO_SCHOOL_TODO_LABEL` override it per inbox.
- The model sees Gmail's preview of the newest message only, re-read on the server, never sent
  from the browser. These items can become a task, an event, or "done" (taken off the label).
- No reply drafts, filing or trash there. "Open in Gmail" opens the right account for replying,
  and **Archive** replaces Trash: it takes the conversation off the label and out of the inbox,
  with undo.
- The Composio allowlist grows by one read (`GMAIL_LIST_LABELS`, to find the label's id). A thread
  may now come off, or go back on, that one user label (`Label_N`, resolved on the server). System
  labels like TRASH and SPAM are still refused.

**Reasoning** — The never-send rule is enforced in code, and Composio drafts would be a new path
around it. Opening Gmail costs one click and keeps the guarantee whole. Archive rather than
trash keeps every Clarify action in those accounts reversible.

**Alternatives considered** — Composio drafts (they break the rule's "drafts only through
`googleFetch`" guarantee). Trash with undo (irreversible after 30 days, and these are someone
else's institution's accounts). Full message bodies (bigger reads that Composio truncates to a
`data_preview`).

**Tradeoffs / open questions** — The model sees less of a work or school email than a personal
one. If a label name differs from the personal one, it has to be set by hand.

## 2026-12-07 — One Clarify item can become several things

**Problem / trigger** — Real items often hold more than one action. A lab email needs a reply *and*
the meeting on the calendar; an assignment is a task *and* a draft due earlier. Clarify turned each
item into exactly one thing, so the second action was lost or had to be typed by hand.

**Decision**
- The model may add up to two extras ("also") to a suggestion. Each extra is a task or an event,
  checked like the main outcome: real projects only, and an event needs a date, a start and an end.
  An extra is dropped if it repeats the main title or if the item is being trashed.
- The card lists the extras under "Also make". Each has a tickbox and an editable title, and is on
  by default. The row says "+1 event" or "+2 more".
- The extras are made first, then the main outcome. If the main write fails, the extras are taken
  back, so nothing is half done. A retry doesn't make them twice. One undo removes the whole set.
- Each extra's notes link back to where it came from (the email, or the Inbox task).
- Bulk apply includes the extras. A row is ready only when every extra is ready: a task needs a
  project, and an event must not clash.

**Reasoning** — Clearing an item should capture everything it asked of you, in one click, without
splitting a single action into steps (the prompt forbids that). Keeping the extras visible and
untickable keeps the person in charge. Writing extras before the main outcome means a failure
leaves the source item where it was, rather than filed with its follow-ups missing.

**Alternatives considered** — An unlimited list of sub-outcomes (too easy for the model to pad).
Todoist subtasks (they hide the event half, and the extras usually belong to different projects).
Making the extras after the main write (a failure there would lose them silently).

**Tradeoffs / open questions** — Extras get only a title, a project, a date and a priority. Sections,
labels and durations stay on the main outcome. Undo is several reverse writes, and one failing
midway leaves part of the set.

## 2026-12-07 — A message row opens in place to the whole message, looking like Gmail or Slack

**Problem.** A Messages row shows a line or two of preview. That's often not enough to decide whether to
reply, archive or make a task, so every decision meant leaving for Gmail or Slack.

**Decision.**
- Clicking a row (or Enter/Space on it) opens a second level under it: the whole message, loaded once on
  first open from `GET /api/messages/full` and kept for the page's life. Several rows can be open.
- Email reads like Gmail: subject, sender and address, to/cc, time, the full body, attachments as chips,
  earlier mail in the conversation folded to one line each (click to unfold), the sender's quoted
  history behind a "···" toggle. Slack reads like Slack: name, time, text, files; the thread when the
  message is in one, the last few messages before it in a DM; the row's own message softly highlighted.
- The row's actions (Reply in Gmail/Slack, Make task, Archive / Mark read, Later) stay at the top and
  repeat under the message, so a long email doesn't need scrolling back up.
- Everything renders as text. HTML email is converted to text on the server; only http(s) addresses in
  the text become links. No provider HTML ever reaches the page.
- Work, school and Slack read through five new Composio read tools on the allowlist (fetch message or
  thread, Slack history, thread replies, user names). Nothing that sends, posts, drafts or deletes.

**Reasoning.** Reading in place keeps the decision where the buttons are. Plain text is the safe choice
for third-party mail: sanitizing HTML well is a large, risky surface for little gain on a dashboard.

**Alternatives considered.** A popover (cramped for long mail, and the row's actions would be detached);
rendering sanitized HTML in a sandboxed iframe (closer to Gmail visually, but heavier and riskier);
fetching full bodies on every page render (slow, and Composio's size limit would fail the whole list).

**Tradeoffs / open questions.** Long conversations show the newest eight emails; a Composio thread too big
to send falls back to the single message. Attachments are listed, not downloadable (open in Gmail).
Images and rich formatting are lost. Slack names cost one lookup per unknown person (cached an hour).

## 2026-12-07 — Clarify fills in the whole task, event or wait

**Problem / trigger** — A clarified task still had to be finished elsewhere: the section, how long
it takes, its labels and a real deadline went unset. Events went on the main calendar whatever they
were, with no sign they clashed with something. "Waiting on" moved a task without saying who it was
waiting on or when to check back.

**Decision**
- The model also proposes, from real lists only:
  - for tasks: a section inside the chosen project, up to three existing Todoist labels, a duration
    (rounded to 5 min) and a hard deadline;
  - for events: one of your writable calendars;
  - for "waiting": who has to act and when to check back.
- The form shows each one: duration and label chips for tasks, a calendar picker for events, and a
  "Waiting on…" form. "Waiting on…" puts "Waiting on X since <date>" at the top of the notes and
  dates the task for the follow-up.
- The server checks each suggested event against that day's calendar, and the form re-checks when
  you change the date. An overlap shows as a warning, not a block, and a clashing event can't be
  bulk-applied.
- Labels are added, never removed, and every undo restores exactly what was there.

**Reasoning** — The Saturday session should end with things that need no second pass. Picking only
from existing sections, labels and calendars means the model can't invent structure. The clash
check is computed, never taken from the model. A warning rather than a refusal respects that
double-booking is sometimes intended.

**Alternatives considered** — New labels or sections on the fly (structure should be deliberate);
refusing clashing events (sometimes intended); a "Waiting" Todoist label instead of the project
(the project already exists and is what Clarify's homes use).

**Tradeoffs / open questions** — Each suggestion call also reads sections, labels and calendars
(three cached reads). Event duration on the calendar still comes from start/end, not the task
duration field.

## 2026-12-06 — Claude chat connects through an MCP-only deployment you approve on the private one

**Problem.** The dashboard's MCP worked only from Claude Code on this computer. Regular Claude chat runs
on Anthropic's servers: it can't reach `localhost`, and Vercel Authentication on the private
deployment turns it away. Chat's connectors sign in with OAuth and can't send the fixed token
Claude Code uses.

**Decision.**
- A second Vercel project from the same repo serves only the MCP and its sign-in (`DASHBOARD_MCP_ONLY`,
  plus a lock on its public host).
- Its `authorize` step sends you to an Allow page on the **private** deployment. Because that page sits
  behind Vercel's sign-in, only you can approve.
- One pre-registered client whose ID and secret are pasted into Claude, with PKCE (S256).
- Codes are one-time. Access tokens last an hour and refresh tokens rotate; all are stored hashed in
  the shared Redis.
- Remote callers get read tools only.
- The Connections window shows "Claude chat: connected, last used" with a Disconnect.

**Reasoning.** The private deployment's protection already guards the inbox, so the sign-in rests on
it instead of adding a password or account system of our own. Splitting the deployment means the
page itself is never on an unprotected domain. Remote writes wait until reads have been used for a while.

**Alternatives.**
- A secret in the connector's URL: an hour's work, but the secret is logged and there's no clean disconnect.
- Vercel's protection bypass secret: it has to ride in the URL too, and it opens the whole dashboard.
- Dropping Vercel Authentication for a login of our own: much bigger, and a mistake exposes everything.
- Dynamic client registration: anyone could register a client, and Claude re-registers on every connection.

**Tradeoffs.** A second project to keep in step: same env vars, same Redis, and every push deploys both.
Only one Claude connection at a time (one grant). On the free plan, Standard Protection leaves the MCP
project's production domain open by design; its proxy then 404s everything but the MCP routes.

## 2026-12-06 — A Connections window shows what's working, and turns sources off

**Problem.** After a deploy there was no way to tell from the page which version was running,
whether each service had read cleanly, or whether Claude was using the dashboard's MCP server at
all. Failures already showed up as notices, but nothing summed things up or confirmed a
source was healthy, and there was no way to stop reading a source short of removing its keys.

**Decision.** A "Connections" button in the footer, with a dot that is green when everything
works, amber when a read failed and red when a service refused its credentials. It opens a window
that shows:
- which commit and environment are running, linked to GitHub;
- each set-up service as Working, Ready (the AI is only called when needed) or Problem, with the
  failed read's cause and fix;
- a switch for each service;
- which services aren't set up;
- the MCP server's state (off, not reachable here, read-only or with task writes), with the last
  tool Claude called and when;
- where shared state is stored.

The switch turns a service off in this browser only (the `off` list in the `dashboard_prefs`
cookie): the server skips that read entirely, so there's no sample data and no error.

**Reasoning.** "Is it deployed?" and "is Claude using it?" are questions about the running system,
so the page itself answers them. The MCP's last call records only the tool's name and time, never
its arguments, in the same store as the conflict marks (Redis or `.data/`). A per-browser switch
keeps a muted source (e.g. school mail on a shared iPad) from touching the account or the other
devices.

**Alternatives.** A server-wide kill switch (env vars already do that, and a page button that
changes the deployment is a bigger risk); a live "ping" for each service (doubles the reads for a
status that the page's own load already proves); an MCP activity log (more stored data than
"is it alive" needs).

**Tradeoffs.** "Working" means this load read the service fine; a service that fails between
loads shows only on the next refresh. A turned-off source stays off in that browser until it is
turned back on; the window makes that visible.

## 2026-12-06 — Clarify becomes a list you can work in any order

**Problem / trigger** — Trying the questions, Clarify felt trapping. It showed one item at a time in the task card, in an order it chose; the only way past an item was Skip; there was no seeing the pile as a whole; and every obvious item ("order shipped", "renew passport") still took its own click-through.

**Decision** — While it's open, Clarify takes the calendar and task area as one wide card. On the left is every item as a row: Inbox or Email, the title, its age, and the AI's suggestion in a few words ("→ Task · Home · Tue, Dec 8"), or its question. On the right is the open item's form. Click any row, or press J/K (S also moves on); filter by source as before. Suggestions fill in for the whole list, six per call, starting with the open item. A row whose suggestion is complete gets a tick box: no open question, a real home (a project, a calendar time, a label, Waiting on, Someday or Done). "Tick all ready" and "Apply N" save them all in one click, the same writes the form would make, with one undo that reverses the whole batch, newest first. Anything that fails stays in the list with a note saying which.

**Reasoning** — Seeing everything at once is what makes it a session rather than a queue: you start with what's easy, leave what isn't, and watch the pile shrink. Bulk apply is still "nothing written until I click", because the click is on suggestions I can read in the list. It only accepts complete ones: replies need writing and deleting a Todoist task can't be undone, so neither is ever applied in a batch. One undo for the batch matches the page's one-slot undo.

**Alternatives considered** — The same list inside the task card, keeping the calendar beside it: narrower, so each row would expand in place and the form would be cramped. A separate full-screen page: the most room, but it was tried on 2026-10-30 and felt like leaving the dashboard. Free order without bulk apply: less risk, but the easy items, the bulk of a Saturday pile, would still take a click-through each.

**Tradeoffs / open questions** — The calendar is hidden while Clarify is open, which the 2026-10-30 "moves into the task card" decision valued for choosing event times. Phase 2's conflict warning on the event form is meant to replace that. A batch runs one write at a time to stay under Todoist's and Google's burst limits, so twenty items take a few seconds. Bulk apply takes the suggestion as it stands; to change one, open it.

## 2026-12-06 — Clarify asks when it can't tell

**Problem / trigger** — Clarify is for a weekly Saturday session: turn the Inbox and to-do emails into real commitments, with the AI doing most of the work. But a rough note like "evie budget thing" doesn't say which project it belongs to, and the model had two choices: guess (and I'd fix it), or leave the field blank (and I'd fill it in). Either way the work came back to me, and a confident wrong guess was the worse of the two.

**Decision** — The model can now ask one short question per item, with two to four answers to tap, and it still fills in its best guess beside the question. Tapping an answer (or pressing 1–4, or typing one) asks again about that item only, with everything I've answered so far. After three questions it has to settle on a guess, which stays editable. "Skip the question, use the guess" drops the question. The question sits above the form, the form stays filled in while it waits, and nothing is written until I click, as before.

**Reasoning** — Asking only costs something when the model is unsure: questions arrive in the same batched call as the suggestions, so a confident batch costs nothing extra. My answers go to the model in their own `<my_answers>` block after the item, marked as mine and trusted, while the item stays untrusted inside `<item>`. Angle brackets are stripped from both, so an email can't close its own tag and pose as my answer. Each answer re-runs one item, so the prompt stays small and well under the 12k cap. A cap of three rounds keeps a vague item from turning into an interview.

**Alternatives considered** — (b) A separate "ask" call for each low-confidence item: an extra call per item, and it depends on a confidence score the model doesn't report reliably. (c) A short chat thread per item: open-ended, more tokens, hard to check, and it turns a quick decision into a conversation. Both make the common case (the model knows) slower or costlier to help the rare one.

**Tradeoffs / open questions** — Each answer is a model call against the shared hourly cap of 30, so a long session full of questions could hit it. If that happens, Clarify could get its own allowance. The model sometimes asks when it could just guess; the prompt tells it not to ask merely to confirm. Demo mode now shows three sample items, one of which asks, with canned answers and no model; saving refuses as every demo write does. A source that fails to load now says which one and why (a `SourceIssue`) instead of "one source didn't answer", and so do missing projects or labels behind a suggestion.

## 2026-12-04 — Claude can manage tasks and say what to do next (MCP writes, opt-in)

**Problem / trigger** — With read access alone, Claude could say what mattered but then I still had to go and do it myself. I asked for task edits, a way to act on a message's suggested step, and a breakdown of what to focus on next.

**Decision** — A `get_focus` tool ranks today's tasks with their reasons (overdue, then deadlines, then due within three hours, then priority), names the next free stretch and which top tasks fit in it, gives a recommended action for each calendar conflict or back-to-back, and lists up to three messages that need an answer. Behind a separate switch (`DASHBOARD_MCP_WRITES=true`), Claude can create, edit, complete and reopen Todoist tasks, and turn a message into a task.

**Reasoning** — These are the writes with the smallest blast radius: every one can be undone (completing undoes a new task; reopen undoes a completion), and none is a delete. They go through exactly the checks and Todoist calls the page's task routes use, moved into one shared helper, so the MCP can't do anything the page wouldn't. The old rule, "a human click before any write", becomes Claude Code's own per-call permission prompt, which is still a person approving each change. The focus breakdown is deterministic rather than AI, so it's the same every time and Claude can explain it; it suggests and never books calendar time, since I don't want time blocks. When a task comes from a message, the server writes its source line from the message's own sender, subject and link, so the message's text can't put words in the task beyond its own subject.

**Alternatives considered** — Archiving or marking messages read through the MCP (Gmail and Slack changes are harder to notice if Claude gets them wrong; next phase, with undo); creating or moving calendar events for conflicts (real events involve other people, and time blocks are something I avoid); an AI-written plan (slower, varies between calls, and the dashboard's own AI was down anyway).

**Tradeoffs / open questions** — Writes are off by default and only work locally for now. Tasks made from personal email have no Gmail link yet (the Messages rows don't carry one). A recommended action for a conflict is text only, so acting on it still happens in Calendar.

## 2026-12-04 — Claude can read the dashboard (MCP, read-only, local first)

**Problem / trigger** — Claude already reaches Todoist, Gmail and Calendar through their own connectors, but not what only the dashboard knows: conflicts across three calendars, one Messages list over Slack, work, school and personal mail with AI summaries, free time before wind-down, the week's load, and Hevy training. Asking Claude "what should I do next?" meant it rebuilt all of that badly, or couldn't.

**Decision** — The dashboard is now an MCP server at `/api/mcp` with five read-only tools (today, messages, week, tomorrow, training). It calls the same loaders the page uses, so every existing safeguard still applies. It is off without a token, refuses web pages from other sites, and stays off on Vercel unless remote use is turned on separately. Phase one is for Claude Code on this computer.

**Reasoning** — Read-only first because it's useful right away and doesn't change who can write to my accounts. The page's honesty rules carry over: a source that failed returns nothing plus the reason, never the sample rows the page also hides, and text other people wrote is labelled as data, since an email could try to instruct Claude. A small hand-written handler (about 100 lines, tools only, no streams or sessions) replaced the official SDK, which brings Express, Hono and a dozen other packages into a deployment that holds my inbox.

**Alternatives considered** — A separate stdio script (duplicates every loader and guard, and can't be reached remotely later); the official MCP SDK (heavier, more surface for little gain at this size); starting with write tools (changes the "a human click before any write" rule, so it gets its own decision).

**Tradeoffs / open questions** — Each call loads the whole dashboard, a few seconds and every source, the same as a page view. Sleep, energy and water check-ins are browser-only, so Claude can't see them. Reaching it from claude.ai or a phone needs the private deployment opened to MCP (Vercel's protection bypass) and likely OAuth, which are later phases.

## 2026-12-03 — Archive clears the whole conversation, like Gmail

**Problem.** Archive on a Messages row only took that one email out of the inbox. Gmail shows a conversation in the inbox while any message in it is still there, so archiving the latest reply in a longer thread from the dashboard could leave the thread sitting in Gmail's inbox. That isn't what "Archive" means anywhere else.

**Decision.** Archive now moves the whole conversation out of the inbox, the same as Gmail's own button, for personal mail (the dashboard's Gmail connection) and for work and school (Composio's thread-level label change). Any other rows from the same conversation leave the list with it, and undo puts the conversation back. A row without a known conversation still archives just its message.

**Why.** Matching Gmail's meaning means a row the dashboard cleared is also clear in Gmail. A new reply still lands in the inbox and brings the conversation back, so nothing gets lost.

**Alternatives considered.** Archiving each message of the thread one at a time through Composio (needs an extra read to list them, and several writes per click); leaving it per message and explaining it (surprising, and the reason to have Archive here is to clear the inbox).

**Tradeoffs.** One more Composio write tool on the allowlist, held to the same INBOX/UNREAD labels and the connected account. Undo returns every message in the thread to the inbox, including any that were archived before, which is also what Gmail's undo does.

## 2026-12-03 — Messages summary chips carry their service's logo

**Problem.** The Messages bar was the one place on the page where sources weren't marked by their logo: each chip was a colored tick, a count and a name ("| 2 Slack"), while the rows below and the task and calendar cards all showed Slack, Gmail, Todoist and Google Calendar marks. It also looked plainer than the rest of the bar's neighbors.

**Decision.** Each channel chip is now a soft pill: the service's logo (Slack, or Gmail for work, school and personal mail), the channel's name, then its count in a small round badge tinted with the channel's color (the same grape / sage / tangerine / graphite as that channel's rows). Waiting on gets the same pill with a neutral badge. Open, the tab row shows the logos too. Same in clean and cards, light, clay and dark.

**Why.** The logo is the fastest way to recognize a service, and it matches every other source mark on the page now. Three inboxes share Gmail's logo, so the tinted count keeps them apart and still ties each chip to its rows. Name first, count second reads as "Slack, 2", like a tab with a badge.

**Alternatives considered.** Keeping the colored tick beside the logo (two markers for one thing, busier); a separate logo per inbox (there isn't one: all three are Gmail); logo with the count before the name, as before (the number then sits between two marks).

**Tradeoffs.** Pills take a little more width than the old text chips, so on a phone the bar wraps one chip sooner.

## 2026-12-03 — Todoist and Google Calendar logos on their cards

**Problem.** The Messages strip's Gmail and Slack icons made it obvious where each row comes from, and that read well. The task and calendar cards gave no such cue, so the page said where messages came from but not where tasks and events lived, or where an edit would land.

**Decision.** A 14px full-color logo sits before each heading: Todoist's on "Today's tasks", Google Calendar's on the calendar's "Today". On by default; ⚙ **Source logos** (`settings.sourceLogos`, `?logos=color|off`) turns them off. They're decorative (`aria-hidden`, a "From Todoist" tooltip), so the headings keep their accessible names.

**Why.** The heading is where a source label belongs: it covers the whole card, costs no row space and pushes nothing down. Full color matches the Messages rows, so every source on the page is marked the same way, and the real brand colors are what makes a 14px mark recognizable at a glance.

**Alternatives considered.** A prototype compared four treatments in daylight, clay and dark, clean and cards: one-color grey that turns to brand color on hover ("quiet"), brand color at half opacity ("faint"), full color, and none. Quiet was the most restrained, but hover doesn't exist on touch, and grey marks are harder to tell apart. Faint looked like a disabled state, especially in dark. A logo in the card's top-right corner would crowd the counts and the Now button.

**Sources.** Google Calendar's icon is Google's 2020 product icon, via Wikimedia Commons (`File:Google_Calendar_icon_(2020).svg`). Todoist's mark is the Simple Icons shape (CC0, taken from doist.com/press) in Todoist's brand red `#E44332` on a white tile. Both are their owners' trademarks, used only to name the source.

**Tradeoffs.** The calendar logo brings Google's blue into light mode, the one deliberate exception to "no blue in light" besides the Todoist P3 ring and the light sky: it's the brand's own mark, not a token, and it's switchable. Two small images per page load (cached, about 1–2 KB each).

## 2026-12-03 — Every message row says what it's about, and the AI reads all channels

**Problem.** Personal rows in Messages showed only the inbox's label ("Action needed", "FYI"), not what the email said, and no row showed the AI's read even though background triage existed: it only ran on the personal inbox and its results never reached Messages. Separately, the AI had been failing on every refresh with "returned nothing", which hid the real cause: a campus chat API was down and redirecting to its outage page.

**Decision.** Each row's text is the message's own opening lines (Gmail's preview for personal mail, as work and school already had). Under it, an **AI** line gives a one-line summary of what it's about and the suggested step with its reason ("AI Wants the onboarding flow reviewed · Suggested Reply: asks for a review by tomorrow"). Background triage now also covers Slack, work and school, using only the preview text the row already shows, keyed by the row; its actions map onto each row's buttons (file and trash become Archive on email, Mark read on Slack). A redirect or web page from the AI service is reported as "unavailable: it redirects to the provider's outage page".

**Why.** The words themselves are the fastest way to know whether something matters; the AI line adds the gist and a next step without replacing them. Sending only the preview keeps what leaves for the AI to the minimum that's already on screen.

**Tradeoffs.** Work, school and Slack previews now go to the same AI provider as personal mail. Summaries appear only once the AI is back and a refresh has triaged the row; until then rows show the preview alone. Suggestions stored before summaries existed are looked at again once.

## 2026-12-03 — "Needs attention" becomes Messages, across every channel

**Problem.** My communication is spread over Slack (a student group's workspace), a work Gmail, a school Gmail and my personal Gmail, and the dashboard only saw the last one. "Needs attention" mixed that inbox with calendar conflicts and overdue tasks, so it read as a grab bag. Work and school calendars weren't on the page at all.

**Decision.** Composio (where those accounts are already connected) feeds them in. The strip under the header is now only communication: **Messages**, one chip per channel with a count, plus Waiting on. A chip or "Show all" opens it in place into a full card of every message, most urgent first; open, the chips become a quiet tab row instead of repeating counts. Each row names its channel (the service's logo, a colored bar in the channel's calendar color), who, where (subject, DM, "@you in #design"), the message and its actions: **Reply** opens it in Slack or Gmail and wears that service's look (logo on a white tile, grape for Slack, the accent for Gmail); **Make task**, **Archive** (email, undoable) or **Mark read** (Slack), and **Later**. Conflicts and tight turnarounds moved into the calendar's header, overdue into the task card's. Work and school events join the calendar and week strip, each meeting once: the same invitation (iCalUID and start) or the same name and time is one event, and my own editable copy wins.

**Why.** "What needs me" is mostly people waiting on an answer, so it gets the prime spot and a shape built for answering; conflicts are a calendar fact and read better next to the calendar. One list across channels beats four inboxes because urgency, not source, decides what I do next.

**Guardrails.** Composio's key could send email or post to Slack, so the dashboard runs only an allowlist (`composio/allowlist.ts`): searches and reads, Slack's read cursor, and Gmail's INBOX/UNREAD labels on the connected account. Nothing sends, posts, drafts or deletes; `check-no-send` refuses those tool names in code. Slack's "waiting" is computed, not stored: the newest DM or mention in a conversation that's newer than my own last message there. Mail and messages are cached in RAM for a minute and never written anywhere.

**How it connects.** The accounts were connected through Composio's chat connector, which lives in Composio's consumer project; a developer project key can't see them. Rather than reconnect five accounts in a new project, the dashboard calls the same MCP endpoint the connector uses, with the Connect key. Composio sends only a preview when an answer is large, so reads are kept small (40 Slack results, events without descriptions) and a preview counts as a failure, never a partial list.

**Alternatives.** A separate Messages page (another place to check). One card per channel (four lists to scan). Keeping conflicts in the strip (dilutes it). Slack's unread state instead of "newer than my reply" (unread counts include every channel I lurk in).

**Tradeoffs.** Work and school events are read-only here and open in Google Calendar: editing them would need write access through Composio. Slack has no "mark unread" in the allowed tools, so undo on Mark read only brings the row back; Slack stays read. Thread replies aren't tracked. The brand logos are the one exception to "no blue in light", like the Todoist P3 ring. Later and Mark read are remembered per browser.

## 2026-11-28 — Nothing fails quietly

**Problem.** The Todoist token stopped working and the task card kept showing a list frozen 19 days earlier, completed tasks included. Next's data cache served the last good copy when a refresh failed (fixed in #96), but the bigger issue was the pattern: a configured source that failed fell back to sample data with a vague "Some live data isn't loading", and seven secondary reads (week strip, all-day banners, Waiting on, Clarify counts, shared "It's fine", Todoist project names) failed with no sign at all. In production nothing was even logged.

**Decision.** Every failed read becomes a `SourceIssue` (`lib/source-issues.ts`): the service, what's missing from the page, the cause (refused credentials, rate limit, outage, timeout, unknown), and the fix. The notice under the top row lists them, one line per cause, with what it took out and a link to fix it ("Todoist rejected the API token (401). Not loading: Today's tasks, Week ahead tasks… Get a new token…"). Refused credentials and unknown errors get the red border and `role="alert"`; outages, which clear on their own, stay calm. The task and calendar cards show why they're empty instead of sample rows, and the marker says "Not loading", not "Sample". The server logs every issue, in production too, as one line with no bodies or tokens.

**Why.** A dashboard you trust at a glance is worse than none when it's wrong without saying so. Sample rows that look like yours are the worst case: you act on them.

**Alternatives.** Keep sample data with a louder banner (still invites acting on fake tasks). Hide failed cards entirely (the gap is easy to miss). A separate status page (nobody checks it).

**Tradeoffs.** The weather card still draws sample weather when Open-Meteo fails, flagged by the notice, because an empty top card breaks the layout. A broken token now shows a red notice on every refresh until fixed, which is the point. Demo mode is unchanged: nothing is configured there, so there are no issues.

## 2026-11-09 — Email triage runs in the background

**Problem / trigger** — AI triage only ran when I opened the reply queue, and only on the first 8 emails, so every open started with "Thinking about this one…" for several seconds. Waiting on others had no AI at all: deciding whether to follow up, and writing the follow-up, was still by hand. I want the answer already there when I look, and said speed matters more than token cost.

**Decision** — Triage now runs ahead of time on the server. Each page render reads what's already done from a store (no model call) and passes it to the page; once the response has gone out (Next's `after()`), the server looks at anything new: every email in the reply queue (in batches of 8, up to 6 calls at once) and every Waiting on thread. Results are stored by message id in the same Redis as the Google tokens (or `.data/triage.json` locally) for 3 days, and the page's own one-minute refresh picks them up. The reply queue opens with every suggestion showing. Waiting on now shows **Follow up** or **Let it go** with a reason; Follow up has a short follow-up already written, which **Review follow-up** opens for editing and **Save to Gmail drafts** saves into the same thread. Let it go offers Done. The queue's own on-demand call stays as the fallback for an email the background hasn't reached yet, and its results are stored too.

**Reasoning** — Running on page render, not on a schedule, means it only spends tokens when I'm actually using the dashboard, and needs no cron (Vercel's free schedule is once a day). Keying by message id makes it incremental: an email is looked at once, not on every refresh. Waiting on is keyed by my last message, so sending another follow-up gets a fresh look. Pre-writing the follow-up but not reply drafts was my call: follow-ups are short and formulaic, real replies usually need my input first.

**Alternatives considered** — Pre-writing reply drafts for every "reply" suggestion: faster still, but most replies need a steer from me, so the drafts would mostly be redone. Splitting the chip counts by suggestion ("3 to reply · 5 to trash"): more to read on the first screen; suggestions stay inside the queue. A scheduled job: too coarse on Vercel's plan, and it would spend tokens while I'm away.

**Tradeoffs / open questions** — The first load after new mail still has nothing stored; suggestions arrive on the next refresh, a minute later, or on demand if I open the queue first. The store holds model output (an action, a short reason, a follow-up draft), never the emails themselves, but a follow-up draft does paraphrase my own sent email. More data goes to the model than before ("send the minimum" now covers every email in the queue, not just the ones I look at), a deliberate trade for speed. A cap of 60 background calls an hour per server instance guards against a loop. Without today's date, the model told me to chase a question about an event that had already passed; the prompt now includes the date.

## 2026-11-08 — The now line snaps after a long absence

**Problem.** The calendar's red now line animates each 15-second move over 15 seconds. That
reads as calm while watching, but after the tab slept (back on the laptop, iPad woken), the
line crawled across hours of calendar to reach the time, so for a while "now" pointed at the past.

**Decision.** If "now" moved more than five minutes since the last tick, the line jumps
straight there (no transition for that one move); normal ticks still glide.

**Reasoning.** The glide is ambient polish; being right at a glance is the job. Five minutes is
well past any normal tick (15s) yet small enough that a short glance away still looks smooth.

**Alternatives.** Drop the glide entirely (loses the calm motion while watching); shorten the
transition (still visibly wrong after a long sleep); listen for `visibilitychange` (misses
a device waking with the tab still "visible").

**Tradeoffs.** None worth noting; reduced-motion users already had no transition.

## 2026-11-07 — Waiting on others

**Problem / trigger** — Needs attention tracked replies I owe, never the ones I'm owed. An email I sent asking for something could go unanswered for two weeks with nothing on the page to say so.

**Decision** — A new chip, "N waiting on others", from sent threads where the last real message is mine, sent 2 to 21 days ago, to someone other than me and not a no-reply address, and that asked for something (a "?", or phrases like "let me know", "could you", "any update" in the subject or the start of the email). The chip opens a list: who, subject, days waiting, with Open in Gmail, **Later** (hide for 3 days) and **Done** (hide for good), both with undo. Reads only; Later and Done never touch Gmail. Logic in `lib/waiting.ts`, the read in `getWaiting()`.

**Reasoning** — The hard part is telling a real "waiting" from an FYI. Requiring an ask keeps the count honest at the cost of missing some; Done handles the rest without a setup step. Two days is the earliest a missing answer means anything; past three weeks it's either dead or handled elsewhere. Later and Done reuse the reply snooze (`reply-state.ts`), so there's no new storage.

**Alternatives considered** — Counting every unanswered sent email: on real data most were FYIs. A Gmail label I'd apply when sending: more reliable but one more thing to remember. A "nudge" draft: possible later, but drafts-only means it still needs me in Gmail.

**Tradeoffs / open questions** — Gmail's snippet is only the first line or two, so a question further down is missed. On the day it shipped, none of my four sent threads in the window counted: three asked nothing in their opening lines, and the fourth had no one else to wait on. The chip stays hidden when nothing counts.

## 2026-11-07 — A health page inside the existing dashboard

**Problem** — Physical health needs a home alongside daily planning: training
consistency, strength progress, sleep, movement, and how the day actually
feels. The first integration will be Hevy; the remaining sources are not
yet chosen.

**Decision** — Add `/health` and a quiet My day / Health navigation. Reuse the
main dashboard's scenic header, date, ambient clock, appearance settings,
palettes, typography, flat cards, hairline rows, and text actions. Training
uses a rolling seven-day view, session details, and comparable working-set
trends. Sleep shows duration without inventing a readiness score. Nutrition
has a reserved section without simulated meal tracking.

**Reasoning** — The useful questions are whether training is consistent,
whether comparable lifts are improving, whether there is room for recovery,
and whether energy feels good. A daily check-in adds the user's experience
without pretending to infer it from a wearable. User feedback on the first
visual pass confirmed that this should feel like another page of the same
dashboard; shared components and styles carry that continuity.

**Alternatives considered** — A separate wellness identity, a large editorial
headline, more decorative icons and prominent action buttons; these made the
page feel disconnected from My day. A composite health/recovery score was
also avoided because there is no validated model or connected source.

**Tradeoffs** — Workout, strength, sleep, and movement trend records remain
explicit samples until adapters exist. Browser-local daily check-ins and
editable targets work now, with a separate source label and a 90-entry
retention limit. They do not sync across devices. Example targets are
editable and not personalized recommendations. No health data goes to AI.
Hevy authentication, source adapters, nutrition, and wearable data are later
work; the provider-independent model leaves room for them.

## 2026-11-07 — Less chrome, clearer questions

**Problem** — The repeated scenic header took vertical space away from health
information. Top navigation felt like tabs, and several cards repeated the
same numbers without enough context for a decision.

**Decision** — Leave the scenic header and ambient clock on My day. Both
pages use a quiet left rail with text tiles. Health opens with compact status:
training against a rolling seven-day target, comparable strength progress,
sleep against a personal target, and the user's logged energy. Charts
explain the status; a short follow-up list links to training, sleep and the
check-in. Earlier workouts, check-in history and sources expand on demand.
Steps and water use only manual entries; the illustrative movement average
and large future-nutrition card are removed.

**Reasoning** — The supplied dashboard-design article emphasizes status,
context, explanation and a next action. These principles map to the user's
goals of building muscle and feeling energized without adding a composite
health score or prescribing a program. Source labels and time windows stay
visible. There is no fake refresh time on sample health data.

**Alternatives considered** — An icon-only rail would save width but lose
the requested words. Moving navigation back to the top on phones would
change the mental model. Keeping every detail visible would preserve the
previous page's length and repetition.

**Tradeoffs** — A narrow left rail takes some horizontal room on phones, so
health cards stack and controls wrap. Workouts need an extra click for older
sessions. The quiet shell changes the layout of both pages, while the
existing My day workflows and header remain intact.

## 2026-11-07 — Quiet icon navigation

**Problem** — The visible My day / Health tiles still took more attention
and horizontal room than the user wanted.

**Decision** — Replace the labels with calendar and heart/pulse icons in a
44px left rail. Reveal each label on hover or keyboard focus as an overlay,
without shifting the dashboard. Escape dismisses it while preserving focus.
Remove the rail's brand text, keep the active state quiet, and retain the
existing palette tokens.

**Reasoning** — Two familiar destinations work well as icons once their
names remain discoverable. Explicit accessible link names, visible focus,
44px targets and reduced-motion support keep the compact rail usable.

**Alternatives considered** — Expanding the entire sidebar on hover would
move content or obscure more of it. Permanent labels were the earlier
choice, superseded by the user's request for less intrusive navigation.

**Tradeoffs** — Labels take a hover or keyboard focus to reveal. Touch users
can navigate with a single tap, and assistive technology always has names.

## 2026-11-07 — Prepare read-only Hevy access

**Problem** — The user has a Hevy API key and needs a way to configure it
and verify access before sample training cards can be replaced safely.

**Decision** — Add a server-only GET client for workout counts, paginated
workouts, routines and exercise metadata. Keep `HEVY_API_KEY` in gitignored
local configuration and the private deployment. An on-demand, same-origin
`/api/health/hevy` probe returns connection status and workout count. It
distinguishes missing/disabled configuration, rejected credentials, rate
limits, unexpected responses and outages. Forced demo mode makes no calls.

**Reasoning** — Authentication can be verified independently from the view
adapter. Fixed-origin requests, no redirects, timeouts, response validation
and sanitized errors keep the credential on the server. Explicit pagination
avoids silently treating partial history as a complete dataset.

**Alternatives considered** — Pasting a key in chat or browser storage would
spread the credential unnecessarily. A broad generic API proxy would expand
the surface beyond read-only integration. Immediately replacing sample
charts before checking real records would risk misleading comparisons.

**Tradeoffs** — Health cards retain sample labels until the next adapter
step. Live account access cannot be verified until the user saves their key.
Requests are not persistently cached during this preparation phase. Before
wiring auto-refresh to live history, add bounded synchronization/caching
that respects Hevy's limits. Nutrition and sleep sources remain separate.

## 2026-11-07 — Connect the health view to real Hevy records

**Problem** — API access has been verified, but the training and strength
cards still show examples. The user wants their own data throughout.

**Decision** — Load complete workout history, exercise metadata, saved
routines and preferred weight units on the server. The health view displays
real weekly sessions, all set details, comparable strength trends, primary
muscle working-set totals and saved routines. Sleep/energy/activity remain
manual entries; the connected view no longer shows sample sleep.

**Reasoning** — Comparisons must use the same exercise and rep count, with
warm-ups excluded and actual logged dates. Assisted movements must not
reward more assistance as improved strength. Missing records must remain
missing, including unlogged sleep nights. API keys stay server-side and
Hevy access remains read-only.

**Alternatives considered** — Fetching only the first history page would
silently truncate trends. Interpolating weekly strength points would invent
observations. Reusing sample data during outages would misrepresent the
user's training. A persistent workout database adds unnecessary storage.

**Tradeoffs** — A shared RAM cache refreshes workouts about every five
minutes and exercise metadata hourly. Concurrent requests share a sync;
lookup reads are limited to four at a time. A labeled previous sync may be
shown for up to 24 hours on transient failures, with a one-minute retry
backoff. Authentication failures clear old data. More than 1,000 workouts
or inconsistent paging fail explicitly instead of producing partial totals.
Optional metadata failures preserve workouts but label derived metrics as
incomplete. Hevy data is never sent to AI.

## 2026-11-07 — Broaden health progress and make the overview visual

Problem: a single lift appeared to represent overall strength, and the summary was mostly numbers. The equal split layout also made sparse individual-lift charts disproportionately prominent.

Decision: lead with a full-width progression panel showing median percentage change across comparable exercises, directional comparison bars, and a four- or twelve-week training activity map. Count each exercise once using the most frequently repeated exact rep count in the selected window (latest matching date breaks ties). Compare first and latest best working sets; classify changes within ±0.5% as steady. Show comparison coverage, unpaired exercises, and the method explicitly. Preserve individual charts in an expandable section. Use a weekly target ring, strength-direction distribution, miniature sleep bars and energy dots in the overview. Missing sleep stays visibly unlogged. The training map opens actual workouts. Guidance becomes a horizontal strip, with history and sleep below.

Reasoning: the visual should answer how broadly training is progressing without implying that one exercise is representative or inventing an overall physiological score. Percentage comparisons allow different exercises equal weight without adding unlike loads. Alternatives included estimated one-rep maxima and total-volume scores; both would introduce additional assumptions or confound exercise mix and strength. Tradeoff: exact-rep matching leaves some workouts unpaired, and the median describes the logged subset rather than all physical strength. Coverage and caveats remain visible. Shared theme tokens and navigation are retained.

## 2026-11-07 — Bottle-based water entry and meaningful strength status

Problem: millilitre entry asks users to do arithmetic, while “0/3 improving” gives little context. Goal provenance was also unclear.

Decision: use bottle icons with add/remove-one-bottle controls and common bottle sizes labelled in US fluid ounces and millilitres. Persist bottle size with the existing local journal; keep underlying volumes and existing records in mL so changing the display size never changes consumption. Partial bottles remain visible for existing values. Use the same controls for the daily water target. Goals explain that defaults originate in the app and edits stay in this browser. Strength status now reads “Holding steady”, “Trending up/down”, or “Building a baseline”, with median percentage change, directional counts and comparison coverage directly beneath it. Unavailable remains distinct.

Tradeoffs: bottles represent estimated volume rather than precision measurements; changing size re-expresses the saved volume. Water still saves with the daily check-in, avoiding creating fictional sleep or energy entries just to log a drink. The goal defaults remain user-editable starters rather than inferred objectives or personalized guidance.

## 2026-11-07 — Tap bottles to log half and full servings

Decision: each bottle is a keyboard-accessible button cycling empty → half → full → empty. Bottles can be adjusted independently during entry, with visible half/full labels and an announced total. Remove the separate plus/minus controls. Enable the same direct interaction in Today's basics, saving water immediately without requiring sleep or energy. Store dated water totals separately in the existing browser journal (90-day retention); fall back to old check-in volumes for compatibility. Saving a check-in synchronizes its water total; deleting a check-in leaves independently logged water intact. Retain fractional millilitres for exact half servings of odd-sized bottles. Bottle-size changes preserve volume. Visual bottle arrangement resets to a compact fill after reload; the saved volume stays unchanged.

Reasoning: tapping should work on the dashboard itself, and logging a drink must not fabricate the other check-in measurements. Keep provider data separate and preserve previous records. Legacy partial amounts remain exact until the user adjusts that bottle to a half or full serving.

## 2026-11-07 — Prepare FatSecret without conflating database and diary access

Problem: the supplied FatSecret application credentials use OAuth 2.0, while importing the user's existing food diary requires separately documented OAuth 1.0 delegation. A successful token request alone must not look like a synced nutrition dashboard.

Decision: store real credentials only in the ignored local environment, read them through server-only config, request minimum basic scope, and expose a guarded no-store status check that never returns tokens. Cache expiring app tokens only in RAM and back off failures. Keep Sources explicit about diary authorization pending. Document capabilities and proposed visual nutrition cards in docs/fatsecret-integration.md. No fake nutrition, new empty API profile, inferred personal targets, or food-diary writes.

Reasoning: shared food data and personal records have different permissions. The user currently only sees OAuth 2.0 credentials. Prepare and validate what those enable while making the remaining external access requirement explicit. Once separate consumer credentials are available, implement account consent and a read-only diary adapter. Alternatives included creating a new profile or treating app authentication as a user connection; neither would import the existing app records. Tradeoff: personal nutrition remains unavailable until FatSecret's user-delegation access is resolved.

## 2026-11-07 — Align training, fuel and recovery by calendar date

Problem: provider-specific panels require mentally matching dates, and FatSecret application authentication still cannot import the user's existing diary.

Decision: add a shared weekly timeline with aligned training, protein, sleep and energy rows, navigation across twelve rolling weeks, and selectable dates. Below it, daily fuel shows four macro slots, optional user-set protein/calorie targets, meal breakdowns when actual records exist, same-day Hevy sessions, and manual sleep/energy/water. Each session opens its real sets. Today's intake is explicitly “logged so far”; other dates still acknowledge incomplete reporting. No targets are generated. Targets save in the existing browser journal; meals do not.

Keep the FatSecret adapter honest: until user delegation is available it returns an authorization-pending state and no nutrition records, without token requests during every render. Missing diary days remain null, not zero or assumed fasting. Manual sleep is aligned to its check-in date (the preceding night), with this convention visible. Standalone water overrides historical check-in water for the same date. Training availability and sample provenance remain explicit. Coverage describes logged data, not adherence or causation.

Alternatives: fabricate a nutrition demo, block all UI work on missing diary credentials, or infer targets from workouts. Instead, complete the unified UX and typed data boundary now, while keeping the external authorization requirement visible. Tradeoff: nutrition plots and meal rows remain empty in the real dashboard until a genuinely authorized diary adapter is implemented. This phase is the integrated presentation and data contract, not a completed personal FatSecret sync.

## 2026-11-07 — No "Focus 25" button on the calendar

**Problem.** The calendar header carried a "Focus 25" button next to Now/Next. It was never
used, and it took space and attention in the header of the card I look at most.

**Decision.** Remove the button. Keep the focus timer itself: "Focus on this" in a task's
editor still starts one, and a running session still shows in the calendar header with
Pause/Stop.

**Reasoning.** Function over polish: a control nobody presses is clutter. Starting a session
from the task it's about is the more deliberate path anyway, so nothing is lost.

**Alternatives.** Remove the whole timer (more churn, and the task-editor path costs nothing);
hide the button behind ⚙ (a setting for a button nobody wants).

**Tradeoffs.** No one-click "just focus" without picking a task first.

## 2026-11-07 — "It's fine" holds on every device

**Problem.** Marking a calendar conflict "It's fine" on the laptop didn't carry over to the
iPad. The choice lived only in that browser's localStorage, so the same conflict had to be
dismissed again on each device, sometimes several times a day.

**Decision.** Save each "It's fine" on the server for the day, in the same private Redis that
holds the Google sign-in (or the gitignored `.data/` file locally), and send today's list with
every page render. The browser still keeps its own copy, so the warning disappears at once
and still works where there's no store (the public demo, which fails closed). Other devices
pick it up on their next refresh, within a minute.

**Reasoning.** The key already names the two events, their exact times and today's date, so
"for the day" and "until either event moves" come for free: a new day or a moved event makes
a new key and the warning returns. Nothing new to learn, no sign-in, and Google is untouched.

**Alternatives.** A cookie (per device, same problem); writing a marker into the Google event
(touches real data and other guests could see it); a full sync layer for every local
preference (much bigger than the problem).

**Tradeoffs.** Keys include event ids and times, stored in the private Redis next to the
tokens. Other local-only choices (snoozed replies, hidden banners) still don't sync; they can
follow the same pattern if they start to bother. No "undo" for "It's fine", as before.

## 2026-11-07 — "Reference files" is one click on every email

**Problem.** Filing to the "Reference files" label is the most common thing done with an
email here, but it took three steps: Move…, find the label among the chips, click it.

**Decision.** Each email in the reply queue gets a "Reference files" button beside Move….
It runs the same move as the chip (with undo). It appears only when the account has a label
by that name (or plain "Reference"), matched ignoring case and spacing, so the public demo
and other accounts never show a dead button.

**Reasoning.** One frequent action deserves a direct button; the rest stay one step away
under Move…. Matching the existing label by name means no new setting.

**Alternatives.** A setting to choose the quick label (more UI for one person's habit);
"recently used labels" first in Move… (still two clicks); letting AI triage pick it (already
exists, but is a suggestion, not a habit).

**Tradeoffs.** The label name is hardcoded; renaming it in Gmail hides the button until the
name matches again.

## 2026-11-07 — Keep missing-data displays quiet

Decision: return to the prior empty-data presentation after trying contextual information icons. Remove the icon component, hover popovers, styling and related assertions. Preserve the existing data-source status and empty-value handling. The user prefers a quieter dashboard without extra missing-data controls.

## 2026-11-07 — Put today's actions before historical insights

Problem: Health led with averages and trends, while the user needs to know what to do today: which workout, what nutrition is logged, water remaining, and how they feel.

Decision: lead with a dedicated TodayActions area containing workout, nutrition and water cards plus a short recovery check-in strip. Let the user choose a saved Hevy routine or a rest day for today's plan; persist dated choices only in the local health journal with 90-entry retention. Show actual same-day Hevy sessions separately and open their sets. Link out to Hevy/FatSecret for logging. Water bottles remain directly tappable, with remaining volume against the existing editable target, explicitly based on logged drinks. Today's nutrition shows real daily macros and protein remaining against a chosen target when diary data exists; otherwise show a concise source status rather than placeholder charts. The detailed nutrition link resets historical browsing to today. Move weekly status, shared calendar, progression and history below Patterns & progress. Remove duplicate action/guidance and water sections from the bottom.

Reasoning: immediate actions deserve the first screen; trends provide context when the user seeks it. Hevy history does not provide a scheduled daily workout, and its routine list must not be silently interpreted as a training prescription. Nutrition and hydration targets remain user inputs. Missing personal diary authorization stays visible and never becomes invented intake. Keep prior visual tokens and the user's preference against info icons.

Tradeoff: workout plans are local and manual; they do not sync to Hevy or other devices. Plans remain distinct from logged sessions. Historical insights take more scrolling, deliberately. Existing check-ins and water entries remain compatible; no external writes or new credentials are introduced.

## 2026-11-07 — Connect the existing FatSecret account through delegated authorization

Problem: food-database authentication and its IP allowlist are working, but daily nutrition requires the separate authorization of the user's existing FatSecret diary. The user has now obtained OAuth 1.0 consumer credentials.

Decision: add a connection setup page, guarded POST start/disconnect routes, and an OAuth callback bound to opaque HttpOnly browser state plus expiring server-side request tokens. Verify the request token, consume state atomically and exchange the verifier using HMAC-SHA1; never create a new profile. Encrypt server tokens using AES-256-GCM with a key derived from the consumer credentials; store in private Redis or owner-only ignored files. Vercel requires Redis. Clear authorization on rejection and provide a disconnect control. The flow is not auto-authorized; the user signs in and approves on FatSecret's website.

Read-only data loading fetches today's entries and twelve weeks of monthly daily summaries. Full older meal details load on selection. Normalize decimal strings, calendar-date integers and entry totals without multiplying servings twice. Missing days stay unknown. Nutrition is cached only in short-lived RAM; saved account tokens are rechecked before cache reuse. Attribute FatSecret where content is shown. Keep the API's broad account grant distinct from the dashboard's read-only implementation. No token secrets in browser props, logs or source; suppress callback URL logs locally and set no-referrer on auth responses. Live validation confirmed that FatSecret’s auth service expects signed form/query parameters rather than the Authorization-header transport used initially. Use POST forms for request tokens and permanent-token read-only diary methods; the documented access-token exchange uses a GET with temporary parameters.

Tradeoffs: consumer-key rotation requires reconnection, and local fallback credentials are single-user server storage. Live consent and provider payloads still require verification with the user's real account. Optional macro targets stay browser-local and are not imported or prescribed by this flow.


### 2026-11-07 — Today’s fuel goals and weekday training schedule

The owner needs daily intake relative to goals and a workout that belongs to
today, rather than a generic routine picker. Today’s nutrition now compares
logged intake against the owner’s stated calorie and protein goals
with bars, percentages, and remaining amounts. Carbs and fat remain supporting
totals with optional editable targets. These are user-provided goals, not
health recommendations; versioned local migrations apply them once and preserve
later edits, including clearing a target.

Saved Hevy routine names determine the weekday plan, with full weekday names
and common abbreviations accepted. Rest days are explicit (configured, not inferred).
Without a matching routine or actual session today the workout card is hidden,
allowing nutrition and hydration more room. Multiple weekday matches can be
selected locally; completed workouts always remain visible even on rest days.
Historical workouts are not used to guess a plan. The weekly target is five
distinct training days, avoiding double credit for two sessions on one day.
The tradeoff is that renamed routines must retain their weekday to appear.

## 2026-11-06 — Tomorrow at a glance in the evening card

**Problem / trigger** — Once the day was done, the calendar said "That's the day." and "Tomorrow: 11 events · 1 task". A count says how busy tomorrow is, not what to get ready for: when it starts, what to wear, what matters most.

**Decision** — The evening card now shows up to three lines: **First** (the first timed event, or "Nothing booked", plus the event count), **Weather** (tomorrow's high/low and condition, with rain only when it's 30% or more), and **Top task** (the most urgent task due tomorrow, earliest first, with how many more). Each line is left out when its source can't be read. All-day banners and "free" holds don't count as the first event. Built from data the page already loads (the week strip and the 2-day forecast), with no new fetch. Logic in `lib/tomorrow-glance.ts`.

**Reasoning** — The evening is when tomorrow is worth a look, and this card is already where the eye lands after the day ends. Three facts answer "what do I need to know before bed" without opening the week view.

**Alternatives considered** — A "leave by" time for the first event: needs a maps API and a key, so left for later. A separate card: more page for something only shown at night. An AI summary: slower and costs a call for three facts we already have.

**Tradeoffs / open questions** — On a short calendar the weather line hides first, then the whole list. Long task names are cut with an ellipsis (full text on hover).

## 2026-11-02 — "That's the day" comes with the dark; the clock is the way into Ambient

**Problem / trigger** — At 8:26pm on a November night, with every event over, the calendar still showed bare hours: the goodnight scene waited for the 9pm wind-down hour, though it had been dark for three hours. And the "Ambient" pill under the clock was a permanent control for something used now and then, and it pulled the eye.

**Decision** — (1) The scene now starts at nightfall (the end of dusk, from the real sunset) or at wind-down, whichever is first. Wind-down at midnight still turns it off. (2) The Ambient button is gone; clicking the clock (or Enter/Space on it) opens Ambient. It keeps a pointer cursor, a tooltip and the focus ring, and nothing else.

**Reasoning** — The scene was held back so it wouldn't appear mid-afternoon; nightfall keeps that promise in summer (after 9pm in June, so wind-down still rules) while matching what's outside in winter. It reuses the sun timing the sky themes already use. The clock is what Ambient shows, so it's the natural thing to click.

**Alternatives considered** — An earlier default wind-down (also moves the wind-down note and the night review, which have their own reasons); a fixed clock hour like 6pm (wrong across seasons); hiding the button until hover (still a control that appears and moves things, and nothing to find on touch).

**Tradeoffs / open questions** — Ambient is less discoverable now: nothing says the clock is clickable apart from the cursor and tooltip. On a winter evening with nothing left, "Plan tomorrow" arrives earlier too, which seems right.

## 2026-11-01 — Hiding an all-day banner from the dashboard

**Problem** — All-day events like "Daylight Saving Time ends" sit above the calendar and take up
first-screen space, even though nothing needs doing about them.

**Decision** — Each banner gets an × on hover that hides it from the day calendar, with undo. It's
remembered in this browser only. Nothing changes in Google, and the event stays in the week view.
A multi-day banner stays hidden for its whole run; a repeating one returns at its next occurrence.

**Reasoning** — The clutter is a dashboard problem, not a calendar problem, so the fix shouldn't touch
the calendar. Other people on a shared calendar can't be affected.

**Alternatives considered** — Hiding only for today would bring a multi-week banner back every morning.
A ⚙ filter by calendar is broader but blunter, since the same calendar holds useful banners.

**Tradeoffs / open questions** — There's no list of hidden banners, so one is only recoverable by
Undo or by clearing site data. Hiding doesn't carry over to another browser.

## 2026-11-01 — Removing the calendar legend

**Problem** — The row of colored dots above the calendar named each calendar, but read as a key to
categories. It isn't one: an event's calendar says little about what kind of thing it is.

**Decision** — Remove the legend. Events keep their colors.

**Reasoning** — A key that doesn't match how I think about my day takes up first-screen space to
mislead. Function over polish cuts both ways.

**Alternatives considered** — An option under ⚙ keeps it for nobody. Coloring by real category
would need a way to categorize events, which is a much bigger idea.

**Tradeoffs / open questions** — Which calendar an event came from now only shows when you open it.

## 2026-11-01 — Event alerts, while a tab is open

**Problem** — Living in the dashboard all day doesn't help if a meeting starts while I'm heads-down
in something else.

**Decision** — An opt-in ⚙ Event alerts setting sends a system notification 10 minutes before each
event while a dashboard tab is open. Clicking it opens the video link if there is one. Declined and
free events stay silent, each event alerts once, and moving an event alerts again at the new time.

**Reasoning** — The cheap version answers most of the need, since the tab is usually open, and adds
nothing on the server. Real push needs a service worker, stored subscriptions and a scheduler, which
isn't worth it until missed alerts prove to be a problem.

**Alternatives considered** — Web push works with the page closed, and is in the backlog as B-13.
Google's own notifications already exist, but can't be told apart from the dashboard's rules, such as
staying quiet for free events.

**Tradeoffs / open questions** — No tab, no alert. Throttled background tabs can run up to a minute
late. If Google's notifications stay on, an event alerts twice. The setting lives per browser, since
the permission does too.

## 2026-11-01 — Plan the day: drag a task onto the calendar

**Problem** — Tasks and the calendar sat side by side with nothing joining them, so the plan for a
day lived in my head.

**Decision** — Drag a task from the list onto the day. It lands on a 15-minute grid at the task's
Todoist duration, or 30 minutes, and creates a linked calendar block. The task isn't changed. Its row
then shows "2:00pm on calendar", and the block can be moved, resized or undone like any event.

**Reasoning** — Dragging is the planning: you see the day and put something on it, which is how the
calendar already works. Keeping the Todoist task untouched means there's one place each thing lives,
and moving a block never quietly rewrites a task.

**Alternatives considered** — A "3h free · 6h of tasks" capacity line was the original headline of
this item. I cut it: I rarely need telling whether there's enough time, so the value is in placing
tasks, and it would have added a number to the page. Writing the time to the Todoist task as well
leaves two copies to drift apart. "Plan with AI" stays ready, but is held until dragging proves slow.

Dragging a block back onto the task list takes it off the calendar, and leaves the task alone.
That came from trying it: dragging one out was the first instinct, so the gesture should work both
ways. Only task blocks do this, so a real meeting can't be deleted by a sloppy drag. Inside the calendar a
block still snaps to times; past its edge the card pops off and follows the pointer, so the gesture
looks like what it does. Let go anywhere but the list and it returns to its slot.

**Tradeoffs / open questions** — Dragging needs a mouse, so phones can't plan yet. A block doesn't
disappear when its task is finished. Today only, for now.

## 2026-11-01 — One day review for overdue tasks and closing the day

**Problem** — "14 overdue" was a number with nothing to do but open each task. And the moment a task
could be planned most easily, the night before, passed without a prompt, so it went overdue anyway.

**Decision** — Overdue reset and End-of-day shutdown became one feature with two modes, taking over
the task card one task at a time. Morning covers what's overdue, with Today as the main choice. From
⚙ Wind down it covers everything still open, with Tomorrow as the main choice. Each task offers
Tomorrow, Next week, Pick a day, Someday, Done, Delete and Skip, and "Move the remaining N to
tomorrow" handles tired nights, with one undo for the whole group. A banner offers it both times
until it's finished or put off with Later. The night review ends with what was finished and moved,
and tomorrow's first event.

**Reasoning** — They're the same job at different times: give each unfinished task a next step.
Catching it at night stops overdue tasks being created at all, which matters more than clearing them.
This came from how I actually work: I do this often, usually late. One Wind down setting keeps the
evening in one place.

**Alternatives considered** — Two separate features would repeat the same screen. A checklist is
faster but less considered. A quiet entry with no banner was the first suggestion, but this is a
daily habit, so it should be offered rather than remembered.

**Tradeoffs / open questions** — A banner both times adds to the page, so Later hides it until the
next review. "What got done" counts only what was finished in the review, not the whole day. Tasks
with a time later tonight still appear in the night list.

## 2026-11-01 — Correctness before new features: testing suspicions before fixing them

**Problem** — The bug hunt left ten suspected problems nobody had reproduced. Fixing all of them
blind risks adding code for problems that don't exist; ignoring them risks wrong data on a page
that's only useful if it can be trusted.

**Decision** — Put this ahead of new features, test each one on real data first, fix what's real
and close what isn't, recording the evidence in `BACKLOG.md`. Seven were fixed and three closed. The
largest change is that a local dashboard now refuses any host name it doesn't recognize.

**Reasoning** — A dashboard that decides what gets your attention is worthless if its counts or
links are sometimes wrong. A closed item with evidence is worth as much as a fix: it says the
question was answered, rather than leaving it open forever.

**Alternatives considered** — Starting with Overdue reset, the quickest visible win, would have
built on unverified ground. Fixing all ten without testing is faster, but would have added code for
two problems that turned out not to exist.

**Tradeoffs / open questions** — The host check means opening a local dashboard from a phone by its
network address needs `ALLOWED_HOSTS`. A Gmail link now names the account, so one saved in a Todoist
task carries that email address.

## 2026-11-01 — Undo after writes

**Problem** — The dashboard does more and more in one click: completing tasks, trashing and
filing email, moving events. A slip meant opening Gmail, Todoist or Calendar to repair it, and the
more actions moved into one click, the more care each click needed.

**Decision** — One small "Task completed · Undo" sheet at the bottom of the page for eight seconds
(hover holds it, ⌘Z works). It's offered for completing a task; date, priority, deadline and move
from the task menu; trash, move and "Wait a day" on email; everything in Clarify that has a reverse;
and moving, adding or deleting an event. Only the latest action can be undone. Every undo is a real
reverse write, not a delayed send.

**Reasoning** — Undo removes the fear from fast actions without adding a confirm step, which is what
keeps triage quick. One slot matches Gmail and keeps the page calm. Doing the write at once means a
closed tab can't lose it, and the state shown is always the real one.

**Alternatives considered** — Delaying each write until the toast expires is simpler to reverse,
but a closed laptop would silently drop actions. A history list of past actions is more powerful
and more to look at. Confirm dialogs on everything would slow the thing this page is for.

**Tradeoffs / open questions** — Deleting a Todoist task has no reverse, so it keeps its confirm
and offers no undo. Edits typed in an open editor aren't covered: the old value is on screen and can
be changed back there. Completing a repeating task is undone by putting its date back, because
reopening one does nothing; Todoist's completion history keeps the entry. Saving a Clarify task puts
it back in the Inbox with its old fields, and undoing a date clear on a repeating task restores the
rule from today rather than the exact next date.

## 2026-11-01 — Declined and "free" events stop counting as busy

**Problem** — A declined meeting still drew on the calendar, raised conflicts and used up free
time. So did anything marked "free" in Google, like a hold or a reminder.

**Decision** — Declined events and timed working-location markers are hidden. Free events stay
drawn but can't conflict, don't use up free time and don't count as booked.

**Reasoning** — The page answers "what do I have to be at". A declined meeting is a no, and a free
event is a note to self that's still worth seeing.

**Alternatives considered** — Drawing declined events faintly, as Google does, keeps the option of
changing your mind, at the cost of clutter on the first screen.

**Tradeoffs / open questions** — Saying "Not going" makes an event disappear from the dashboard, so
changing your mind later happens in Google Calendar.

## 2026-11-01 — A stray click no longer loses a new task or a ramble

**Problem** — The new task form and Ramble closed on any outside click or Esc, taking what you'd
typed or said with them.

**Decision** — Once there's content, only their own buttons close them. In Clarify, Esc from a field
leaves the field, and a second Esc leaves Clarify.

**Reasoning** — Losing a thought is far worse than one extra click to close. It extends the rule
that an in-progress edit must never vanish, which until now covered only the editors.

**Alternatives considered** — Keeping a saved draft would survive a closed tab too, but adds a state
to explain for something that's rarely worth keeping past the moment.

## 2026-11-01 — Needs attention: one line of counts instead of a row of cards

**Problem** — Each attention item was its own tinted card with three lines of text. Long
titles wrapped, cards in a row came out uneven, a fifth item sat alone on a second row, and
the section took about 230px at the top of the page, pushing the calendar and tasks down.

**Decision** — One line beside the heading: a count and a word per kind ("2 conflicts",
"14 overdue", "1 blocking someone", "3 replies waiting"). Each takes the look of the style
it's in: under Clean, a text button with the calendar's thin colored bar and a normal row
hover; under Cards, a small tile with a dot, like that style's count pills. The names moved
to a tooltip and to what a click opens. A chip with several conflicts or turnarounds lists
them first, then opens the existing resolve card. A meeting with the same name and times on
two calendars no longer counts as conflicting with itself.

**Reasoning** — The strip's job is to say whether anything needs you, and a count answers
that at a glance. Clean's rule is no pills and a bar as the only category marker, so literal
chips would have looked foreign on the default style. Red and amber stay on the bar and the
text stays plain, so a busy day doesn't turn the top of the page into a row of warnings.

**Alternatives considered** — Single-line rows keep the names visible but stay about 150px
tall. Three columns by source are tidy but taller, and look unbalanced when only one source
has anything. Literal rounded pills were the first mockup and don't match Clean.

**Tradeoffs / open questions** — You see counts, not names, until you hover or click, and
hover doesn't exist on a phone. "Same meeting" is an exact match on name, start and end, so
a copy with a renamed title or shifted time still shows as a conflict.

---

## 2026-10-31 — The sky follows the day

**Problem** — The dashboard knew only two times of day, sun up and sun down, and its top card
looked the same at 8am and 5pm. The owner asked for themes for morning, noon, afternoon and night
that fit the existing look.

**Decision** — Seven parts of the day (dawn, morning, noon, afternoon, golden hour, dusk, night)
counted from the real sunrise and sunset, under ⚙ **Sky** (Time of day, on by default, or Plain).
Each part has one palette per theme. Weather doesn't get its own palettes: it veils the part's
colors toward a grey and dims the horizon glow. The sun also walks its real arc across the card.

**Reasoning** — Sun-based parts stay true in a northern November, when 5pm is already dusk; clock
hours wouldn't. Part × weather would be 56 combinations in each of three palettes; seven palettes
each with one veil rule cover them all, and a new weather needs one line.

**Alternatives considered** — *Retinting cards and accents by the hour:* striking, but task colors
and text contrast would change through the day. *A separate palette per combination:* too much to
keep consistent. *Clouds at night:* left out, per the earlier "no clouds at night" decision; night
weather shows as a greyer sky under the same stars.

**Follow-up, same day: pick a sky, and Ambient joins in.** ⚙ **Sky time** and **Sky weather** (Auto
by default) hold the sky at any part or weather, because the owner wanted to switch between them, not
just preview by URL. A pick moves the sky only: clock, greeting and forecast stay true, so a
held storm can't be mistaken for a forecast. It does stay until set back to Auto. The ambient
screen now uses the same skies and follows the page's light or dark, where it used to follow
the sun on its own; Plain keeps that older look.

**Then: a brighter day, and something to watch.** The owner found daytime too dark, and wanted a daytime
answer to the stars. Dark's morning, noon and afternoon moved from deep teal to a clear blue, held
just dark enough for light text in the top card, and brighter on the page behind the cards where
no text sits on the sky. Fair-weather clouds now sail past and small flocks of birds cross now and
then, on clear and partly cloudy days, the way meteors cross at night. They're drawn in the top
card too, since the page's only show between sections, but faintly there because they pass behind
text. Light stays cream: it wasn't the dark one, and its no-blue rule was a deliberate choice.

**Then: pale blue as a choice.** The owner wanted both, so ⚙ **Light sky** offers Cream (default) or Pale blue.
It colors morning, noon and afternoon only, so low sun stays warm, and stays out of tokens: cards and
accents keep no blue. Desert clay gets a dustier blue so it still sits with the sand.

**Then: narrowed to daylight, and back into the background.** The owner liked pale blue enough to make it
the default, but only for full daylight, and loves the original night sky. So night has no theme at
all, it's the original scene and cards; morning went back to its earlier cream and teal; and blue,
clouds and birds are noon and afternoon only. Art also moved out of the working cards: they're now
97% opaque under the themes, while the top card turned see-through with its own sky at half strength.
This replaces the bright sky in the top card and the night palettes described above. Clouds and
birds then came back to morning at the owner's request; its colors stayed cream and teal. Picking Night now
always shows the dark page, because the original night sky was made for it and the owner picked it to see that.

**Then: no cloud cover over the sky.** The owner felt cloudy and fog hid the point of the background, and
partly too. Under sky themes all three now draw as clear, and they're gone from ⚙ Sky weather.
The tradeoff is that an overcast day shows a clear sky while the text still says overcast: the words
carry the forecast, the background is there to be nice to look at. Plain keeps the old scenes.

**Tradeoffs** — Only the sky changes, so most of the page stays calm and the effect is strongest
in the top card. Text sitting on the sky needed help: the first dark golden hour left axis labels
near 1.5:1, so the glow is capped and secondary text in the top card leans on the ink. Light
keeps its no-blue rule, so light nights are plum, not navy.

## 2026-10-31 — Sample data has to say it's sample data

**Problem / trigger** — When a Google sign-in died, the dashboard quietly fell back to made-up events and replies. The "Reconnect Google" link lived on `PlanCard` and `EmailList`, both archived, so nothing on the page said anything was wrong, and the attention strip could raise conflicts between fake events.

**Decision** — A one-line notice under the top row names what's sample and carries the Reconnect link; the calendar carries the same tag. Sample rows no longer feed the attention strip, and "Nothing missed" hides while a source is down.

**Reasoning** — A dashboard you decide from must never present invented data as yours. One notice is seen at once, wherever the failure is, and it survives future layout changes because it isn't tied to a card.

**Alternatives considered** — Only a tag on each card: easy to miss, and the weather has no good spot for one. Showing nothing instead of samples: more honest but looks like a free day, which is worse without a notice.

**Tradeoffs / open questions** — Sample events still show in the calendar and the day note can still mention them; the notice is what keeps that honest.

## 2026-10-31 — Typing a date no longer moves the task

**Problem / trigger** — A date input is valid after one keystroke, so typing "1" in the task menu's "Pick a day" moved the task to January and closed the menu.

**Decision** — A typed date waits for Enter or a "Set to Sat, Jan 31" row. A day clicked in the browser's calendar still applies at once. Leaving the field drops a typed date rather than saving it.

**Reasoning** — A click on a day is a finished choice; a keystroke isn't. The row states the result before it happens.

**Alternatives considered** — Saving on blur, the convention for our editors: one stray keystroke then a click away would still move the task, the same bug more slowly. Always requiring "Set": safe, but an extra click for the common case.

**Tradeoffs / open questions** — This is a deliberate exception to "editors save on blur", because here a half-typed value is a valid and wrong one. Applies to Date and Deadline in the task menu and in every form using it.

## 2026-10-30 — Clarify stays out of the way

**Problem / trigger** — A Clarify button in the card header, then a tab with a count in the title,
both asked for attention on days it wasn't wanted. Clarifying is something you sit down to do, not
something the dashboard should keep offering.

**Decision** — One faint word, "Clarify", at the right of the task card's footer. There's no count
on the page (it's in the tooltip), and the word only appears when something is waiting. Inside,
the card shows "N left" and "Back to tasks".

**Reasoning** — The morning view is about today. An Inbox count is a small standing nag, so it's
left for when you've chosen to go in.

**Alternatives considered** — The header button and the tab, both tried and dropped for being too
present. Only reaching it from the settings panel (too hidden for something used weekly).

**Tradeoffs / open questions** — With no count, nothing tells you the pile is growing.

## 2026-10-30 — Add task and Ramble stay in view

**Problem / trigger** — "+ Add task" and Ramble came after the last task, so on a full day they
were scrolled out of the card.

**Decision** — Both sit in a footer pinned under the list. The list scrolls above it.

**Reasoning** — Adding is the card's most frequent action, and the footer keeps it where Todoist
users expect it, under the list, without having to scroll there.

**Alternatives considered** — The card header, with Clarify (too crowded beside the title and
counts in a narrow column).

**Tradeoffs / open questions** — The footer takes a little height from the list. On stacked
layouts the card doesn't scroll on its own, so the footer simply follows the list.

## 2026-10-30 — Quiet task fields; Clarify moves to the card header

**Problem / trigger** — The name field in a task form showed a thick accent ring around an accent
underline, loud on a form you use repeatedly. The Clarify button sat at the bottom of the task
list, below whatever the list scrolled past, and read as a third way to add a task.

**Decision** — Task fields follow Todoist: the name is plain bold text with no box or ring, and
other fields firm up their hairline on focus instead of showing the accent ring. Clarify is a
small button in the task card's header, beside the counts (later replaced; see "Clarify stays out of the way").

**Reasoning** — The caret already shows where you are typing. Clarify is a mode for the whole card,
so its control belongs with the card's title, and there it's always visible.

**Alternatives considered** — A softer accent ring (still competes with the content). Putting
Clarify in the "Needs attention" strip (that strip is for what's urgent, and an Inbox isn't).

**Tradeoffs / open questions** — The global accent focus ring stays everywhere else, including
buttons. Task fields rely on the caret and hairline, which is a quieter focus cue.

## 2026-10-30 — Clarify moves into the task card

**Problem / trigger** — The full-screen Clarify mode was a harsh jump: the dashboard disappeared to
do something that is really part of working through tasks.

**Decision** — Clarify now takes over the task card and "Back to tasks" returns it. The item sits
above the decision in one column, the email text scrolls in a short box, and everything else on
the page keeps working. Clearing an item refreshes the page, so a new event appears on the calendar
beside it. S and Esc only count while focus is inside the card.

**Reasoning** — It feels like the same place in a different state, not a trip elsewhere. It's also
more useful: choosing a day or time for an event is easier with the calendar in view, which the
full screen hid.

**Alternatives considered** — A drawer sliding over the right side (softer, but still covers the
page and adds a layer). Softening the full screen (still leaves the dashboard).

**Tradeoffs / open questions** — Long emails get much less room than they had, so "Open in Gmail"
matters more. On layouts under 900px wide the card stacks under the calendar.

## 2026-10-30 — One task menu everywhere

**Problem / trigger** — Trying Clarify, its task form was yet another way of setting up a task.
There were already three: Todoist's menu on existing tasks, an older form of chips and a
three-level priority in "+ Add task" and the email task form, and Clarify's own fields.

**Decision** — The Todoist menu is the one way to set a task's date, priority, deadline and
project. `TaskFieldsMenu` is that menu inside a form: Clarify, "+ Add task", the email task form,
the full editor and each Ramble row all use it. It has the same icons, flags, date panel and
searchable Move to… with sections. New tasks now start at P4 (they started at P2), and they can
land directly in a section.

**Reasoning** — Setting up a task is a habit, so the controls should be the same wherever it
happens. It also brings real P1–P4 to every path; the old form could never set P3.

**Alternatives considered** — Popping the right-click menu open from a form button (two layers
where one will do, and that menu saves at once, which a task that doesn't exist yet can't do).
Restyling each form separately (three copies to keep in step).

**Tradeoffs / open questions** — Labels, duration and notes aren't in Todoist's menu, so they stay
as fields under it. Clarify keeps to the menu plus the name, so labels and duration there still
mean opening the task afterward. In Clarify, Inbox isn't offered, because moving an item out of
it is the point.

## 2026-10-30 — Clarify: a mode for what isn't a task yet

**Problem / trigger** — The Todoist Inbox and the Gmail `@@TO-DO` label hold rough
things: captured fast, not yet real tasks. 16 tasks and 15 threads were sitting in
two apps, with nothing that made anyone decide what each one was.

**Decision** — A full-screen Clarify mode, opened from the task card with a count
beside it. One item at a time, both sources in one queue (filter tabs for Inbox or
Email), anything urgent or due first, then oldest. The left side shows the item as
captured; the right side turns it into a task, an event, a reply draft or a filed
email, or sends it to Waiting on or Someday, marks it Done, deletes it, or skips it.
With AI on, the form arrives filled in, including a rewritten next action.

**Reasoning** — Clarifying is a different kind of attention from reading a dashboard,
so it gets its own screen and one decision at a time. A single queue means the work
gets done without choosing which pile to start. The rule that an item only leaves
when it has a real home is what makes the queue shrink honestly: a task can't be
saved without a project other than Inbox, and an email leaves `@@TO-DO` only once
what it became exists. Skips last for the session and come back at the end, so
"not now" is allowed without being lost.

**Alternatives considered** — Two separate passes (simpler, but it's two chores); a
popover like the reply queue (too small to read an email and fill in a form); a card
on the page (always visible, and it would push actionable content down); bulk
triage in a list (faster to scan, but it encourages sorting instead of deciding).

**Tradeoffs / open questions** — AI suggestions arrive in batches of six so a full
queue costs about five calls, not thirty, against the hourly cap. Emails work on
whole threads, so a label on two messages is one item. An event made from a task
completes the task, since the calendar now holds it. There's no undo: Delete and
Trash need a second click, a completed task can be reopened in Todoist, and a cleared
email can be relabeled in Gmail. One rough item can't yet split into several tasks.

## 2026-10-30 — AI email triage that learned how I handle mail

**Problem / trigger** — The reply queue showed each email with a row of
buttons, but the actual work was deciding which one to press, email after
email. Most of those calls repeat: an application receipt always goes to
"Jobs", a sign-in alert I caused always goes to Trash.

**Decision** — Each email in the queue now shows one suggested action with a
one-line reason ("Suggested: **File to Jobs** · application receipt, nothing
to do") and a button that runs it through the existing actions. There are
five actions: Trash, Make a task (opens the task form, already filled from
the email), Reply (opens the AI drafter, then offers "File to <label>" once
the draft is saved), File to a label, and Leave it (hide for a day). One
model call covers the whole queue (`POST /api/replies/triage`). Suggestions
load when the queue opens and are cached for the page load. The model gets a
short, private "how I handle email" profile as few-shot guidance.

**How the profile was built** — A read-only pass over my past Gmail
(`npm run email:profile mine`) sorted about 150 emails by what I'd actually
done: replied in the thread, trashed, filed under a label, archived, left in
the inbox, or turned into a Todoist task. Then I answered eleven questions
about representative or ambiguous cases, shown as sender, subject and
snippet: recruiter scheduling, "complete your application" nudges,
application receipts, rejections, bank alerts, security notices, chat
digests, a person sending a doc. That became about a dozen rules and a dozen
anonymised examples ("Recruiter at a company I'm interviewing with", never a
name). The profile is stored in the same Redis as the Google tokens, or in
the gitignored `.data/` folder. It is never in the repo, and the public demo
has neither store, so it never sees one.

**Reasoning**
- *Suggest, never act.* Trash and Move go through Gmail, and a wrong guess
  costs more than the click saves. One click per email keeps a person in
  the loop and is still far faster than deciding from scratch.
- *A fifth action, File.* The brief said four, but the mail history showed
  that filing into labels (Reference files, Jobs, @@TO-DO, Waiting On) was
  my most common habit after Trash. Without File, triage would have
  suggested "Leave it" for half my mail. I agreed to add it during the Q&A.
- *Reply can carry a follow-up label.* What I described was "reply, then
  file": Waiting On when I expect an answer back, Reference files when I
  don't. So the reply suggestion can name a label, offered as a button only
  after the draft is saved.
- *Asking beat inferring.* The history alone was misleading: "Reference
  files" held receipts, replies and legal notices alike, and the only email
  I'd ever turned into a task looked like ones I'd filed. Eleven quick
  answers settled what months of labels couldn't.
- *Validated on the server.* The model may only answer with an index we gave
  it, an action from the fixed list, and a label that exists in my Gmail
  (checked against the live label list). Anything else gets no suggestion.
  Emails sit inside `<email>` tags and are marked untrusted. The worst a
  prompt injection can do is a wrong suggestion that still needs my click.

**Alternatives considered**
- *Auto-apply high-confidence suggestions.* Rejected: nothing here writes
  without a click (the same rule as drafts and Task Assist).
- *One model call per email.* Simpler, but six times the calls against an
  hourly cap of 30. One batched call takes about 3s for eight emails. Each
  email's body is trimmed to whatever is left of the 12k input cap after the
  prompt and profile (up to 1,100 characters each).
- *Learning continuously from every click.* Appealing, but it would quietly
  store a log of my mail decisions. A small profile I can read, and rebuild
  on purpose, is easier to trust.

**Tradeoffs / open questions** — The profile is a snapshot: new kinds of
mail fall back to the general rules until I re-run the Q&A. Suggestions load
when the queue opens, which spends one model call per page load (when there
is mail). The first test missed a founder's sales email written like a
personal note (it suggested Reply); one added rule fixed it. Expect more
misses like that, and treat them as profile edits, not code changes.

---

## 2026-10-30 — Clean becomes the default style

**Problem** — The user liked the calendar on localhost and couldn't find it on the
live site. Style is saved per browser and per site, so Clean, the experiment they'd
switched on locally, never reached it.

**Decision** — Clean is now the default; Cards stays under ⚙ Style. All-day banners
take the same treatment as Clean's calendar blocks (pale tint, solid bar), so they
sit with the events rather than shouting. The public demo gets the same default.

**Tradeoff** — A browser where Cards was explicitly chosen keeps it, so it needs one
click under ⚙.

## 2026-10-30 — All-day events as banners

**Problem** — Deadlines, holidays and term dates never reached the dashboard: it
only read events with a time, so "Final day to withdraw" was invisible here.

**Decision** — All-day events show as banners: a row above today's hours (up to
three, then "+N more") and the week's existing All day row. They open the same
event card, which says "All day". The row shows in both calendar looks.

**Reasoning** — They're kept out of `agenda` on purpose. Everything reading it
(conflicts, the next-up line, free gaps) would treat a deadline as a 24-hour
meeting. Booked hours and "Heavy" ignore them too.

**Tradeoffs** — "Working location" markers are left out. A multi-day event
shows on each day rather than as one bar across the week, as Google draws it.
Dates of an all-day event can't be changed here; the card says so.

## 2026-10-30 — A Google Calendar look for the calendars

**Problem** — The user reads Google Calendar all day; the dashboard's pale tinted
blocks ask them to learn a second way of seeing the same week.

**Decision** — An opt-in look (⚙ Calendar: Dashboard / Google, `?cal=google`) for
the day calendar and expanded week:
- solid color blocks with dark text, a gap in the surface color, 8px corners;
- a cascade for overlaps: later events start further right and overlap earlier
  ones, so a block keeps enough width to read (`cascade()` in `lib/gcal-look.ts`);
- "8 AM" hours, "10:10 – 11:15am" times, and short blocks on one line
  ("1:1 Check-in, 9:15am");
- a plain red now line with a dot, and the weekday over a circled date.

It's only a look: dragging, drawing, the event card and the pull for earlier hours
are unchanged. Opt-in, so the two can be compared first. Dashboard stays the default.

**Alternatives considered** — Replacing the look outright (no way back to compare);
a separate calendar component (two copies of the drag and draw logic to keep in
step).

**Tradeoffs / open questions** — All-day events and deadlines (Google's red
banners) aren't shown here, because the agenda only reads timed events. The main
calendar still shows one day, not Google's five.

## 2026-10-30 — The event card reads like Google Calendar's

**Problem** — Clicking an event opened an edit form straight away. Most of the
time you want to read an event (who's coming, where, how often), and the user
already knows how to read Google's card.

**Decision** — The card now opens in a read view modelled on Google's: actions
along the top (edit, delete, email guests, more, close), the color square and
title, the date and repeat line ("Weekly on Monday, Wednesday, Friday, until Nov
18, 2026"), Join, location, guests with their answers and the organizer, notes
with clickable links, reminders, the calendar, and "Going?" pinned to the bottom.
The pencil opens the existing form, with a Back.

**Details that matter**
- **Loaded on open, not on refresh.** Guests, the repeat rule and reminders come
  from `GET /api/events/[id]` when the card opens, so guest emails aren't in the
  page's data on every 60-second refresh. It costs a moment of "Loading
  details…".
- **Actions follow what's allowed.** Two separate rules: "Going?" needs write
  access to the calendar, and edit and delete also need you to be the organizer
  (or the event to be the calendar's own, or guests allowed to edit). A team
  meeting someone else organized can be answered but not changed here; ⋮ opens it
  in Google. Delete is held back on those on purpose: what it does for the other
  guests isn't confirmed, so it isn't offered on someone else's event.
- **Going?** writes your answer for this occurrence with `sendUpdates=none`, so
  no email goes out from it. Your answer shows at once, and goes back if Google
  refuses. Google's "all events" option is left out.
- **Email guests** opens a Gmail compose window for you to write and send
  yourself. The never-send rule stands: nothing here sends.
- **Week events** now load location, link and notes too; they used to come through
  with only a name and time.

**Size** — Like Google's, the card is large and sits beside the event: about a third of
the window wide (400–500px), up to nearly full height, moved so it stays on
screen (`Popover align="side"`). It used to be 448px at most and squeezed into the
room below the event. Lists of more than 8 guests fold behind an arrow, so the
notes aren't pushed off the card.

**Left out** — "Take meeting notes" and "Set your working location" only work
inside Google. Guest photos aren't in the API, so avatars are initials.

**Alternatives considered** — Keeping the form with Google's styling (still a form
when you want to read); fetching all details with the agenda (simpler, but puts
every guest list on the page and adds a call per recurring series).

**Read-only calendars** — The dashboard signs in as one Google account. An invite
sitting on a calendar that account can only read (the school's) can't be answered
from here: Google refused the first real try. Those events show your answer with
a "Change in Google Calendar" link, not buttons that can't work. Connecting that
account too would fix it, if the school allows it.

## 2026-10-30 — The conflict card shows the overlap, not just says it

**Problem** — The card listed two events and "50 min of overlap". Whether that's
a sliver or the whole meeting takes a mental sum from two time ranges.

**Decision** — A small calendar snippet in the card: the two events side by side
on a short time scale, as the day calendar draws them, sized by duration and in
their calendar colors, with the shared stretch striped across both. It shows a
tight turnaround the same way, without the stripes. The event rows below went to
one line each, so "It's fine" stays on screen.

**Alternatives considered** — A horizontal bar (shorter, but unlike the vertical
calendar it stands in for); replacing the event rows with the snippet (the rows
are where Edit lives, and they carry the full times).

**Also fixed** — The card's color bars were always grey: its own fallback
overrode the color each event carries.

## 2026-10-30 — Ramble, our own: talk, get tasks back

**Problem** — The user likes Todoist's Ramble (talk, and it becomes structured
tasks). Ramble is an in-app beta with no public API, so the dashboard can't call
it.

**Decision** — A "Ramble" button beside "+ Add task" opens a panel:
1. **Start talking.** The browser's own speech recognition (Web Speech API)
   fills a text box live. The box is editable, and typing or pasting works too,
   which is also the fallback in browsers without speech recognition.
2. **Make tasks.** `POST /api/tasks/ramble` sends only the text and the names of
   the user's Todoist projects to the AI model. It returns separate tasks, each
   with a date (resolved against today: "Friday", "tomorrow at 6", "next
   week"), a time, P1–P4, and a project matched to one that exists.
3. **Review.** Each task has a checkbox and an editable title, with its date,
   priority and project shown.
4. **Add N tasks** creates the ticked ones in order (`POST /api/tasks`, which now
   takes `todoistPriority`). If one fails, the ones before it are already marked
   added, so a retry doesn't duplicate them.

**Safety (AI route rules)** — `guardAi` (fails closed, same-origin, hourly cap);
input capped at 3,000 characters; output validated on the server:
- dates must be real and fall between today and a year out;
- times must be HH:MM, and only with a date;
- priority must be 1–4;
- projects must match an existing project, or the task goes to the Inbox.

The transcript is marked as data, not instructions. The button shows only where
the AI is set up and tasks are live.

**Privacy note** — In Chrome, speech recognition runs on Google's servers; Safari
can do it on the device. The panel says so ("Speech is turned into text by your
browser"). Our model only ever receives text.

**Alternatives considered** — Recording audio and sending it to a speech-to-text
API (another key and another data flow); a live audio model like Todoist's (not
available on our model).

**Tested** — With the real model: a typed ramble became three dated, prioritised,
project-matched tasks. Adding was intercepted in the browser, and one task was
created and deleted in real Todoist to confirm a P1 at 10:00 lands as
"Oct 31 10:00 AM", P1.

## 2026-10-30 — A batch: click-for-menu, clickable week, resolvable conflicts, Ambient, two greeting cards

**Tasks: a click opens the Todoist menu too.** Right-click and left-click now do
the same thing, as the user asked. The menu's Edit (or E) still opens the full
editor, so nothing is lost. Enter or Space on a focused task opens the menu
under it.

**The week view's events are clickable.** In the expanded week (the grid, the
all-day banners, and a picked day's agenda), a click opens the same event card
as today's calendar, with that day's date filled in. `WeekEvent` now carries the
full event, so the card has location, link and notes.

**Conflicts and tight turnarounds can be resolved.** Before, they only warned.
Clicking one opens a small card listing both events:
- **Edit** on either opens it to move, shorten or delete it.
- **Show on calendar** scrolls there, as before.
- **It's fine** dismisses the warning. It's remembered in this browser, keyed by
  both events *and their exact times*, so it comes back if either one moves.
  Nothing is written to Google.

**Ambient.** A button under the clock (or in the footer with the classic top
row) opens a full-screen, non-functional screen to leave up: a large, light
clock and the date over the day's sky. At night that's a deep gradient with
stars, meteors and a crescent moon; by day, a soft sky and a warm sun. The
cursor hides when idle, the display is kept awake where the browser allows,
and any key or click goes back. It's named Ambient rather than Focus because
"Focus 25" is already the calendar's timer.

**Two greeting cards to try** (⚙ Top row: Curve / Simple / Brief / Classic; the
default is unchanged). The user found the day's temperature curve unhelpful.
- **Simple:** now, high/low, feels-like (when it differs by 3° or more), and one
  rain-or-wind line. No curve.
- **Brief:** the same, plus up to four short lines that change plans:
  - when rain starts and stops, named against a meeting it lands on ("during
    Career & Life Design");
  - wind and strong UV, only when they're notable;
  - sunset, with the light left once it's under 3 hours;
  - tomorrow's high/low and rain, from late afternoon.
- New data: the daily high and low, the current feels-like, and the rest of
  today's rain window, wind peak and UV peak, plus tomorrow (Open-Meteo, now
  two forecast days).

**Alternatives considered** — For the greeting card: hourly icons (still a chart
to read); an AI-written weather sentence (slower, and less exact than computed
lines). For Ambient: a dimmed dashboard (still functional, which it's meant not
to be).

## 2026-10-30 — Partly cloudy keeps the stars

**Problem** — The night scene (stars, meteors, moon) seemed to disappear. The
scene had one "cloudy" sky for both partly cloudy (WMO code 2) and overcast
(code 3), and "cloudy" draws no stars at all. So a partly cloudy night, common
here, showed a plain dark page: the effect looked broken when it was really
being too literal about the weather.

**Decision** — A new `partly` sky kind (code 2). It keeps everything the clear
sky draws (sun and drifting sunbeams by day; stars, meteors and the moon by
night) with two soft clouds passing over. Overcast (code 3), fog, rain and snow
are unchanged. `?sky=partly` previews it.

**Alternatives considered** — Always drawing stars at night whatever the
weather (then the scene stops saying anything about the sky); treating code 2
as clear (loses the hint of cloud).

**Follow-up, same day: stars every night, meteors in the top card.** Even after
that fix the user saw no night sky. Two causes:
- Any cloudier night still went dark.
- The page-wide stars and meteors live *behind* the solid cards, and meteors are
  cut out wherever a card is, so on a normal screen they only show in the thin
  gaps between cards.

Now the stars, meteors and moon show on **every** night, with clouds, fog, rain
or snow drifting over them. The top weather card also gets three meteors of its
own, so they cross the part of the screen you're actually looking at. This
reverses the earlier "the scene should say something about the sky" reasoning
for nights: the user wants the night sky itself, and the weather layer on top
still tells you what's happening. Reduced motion and ⚙ Motion → Still keep it
still.

**Then: no clouds at night.** The clouds (and fog mist) are soft, heavily
blurred blobs. Over a night sky they read as a smudge on the greeting card, not
as weather. At night they're no longer drawn; rain, snow and storm flashes
still are. By day the clouds stay. The top card also loses the frosted-glass
filter the other cards use over the page scene: it's ~93% opaque, so the blur
only smeared the faint stars behind it.

## 2026-10-30 — The top row becomes one card (Classic stays as a setting)

**Problem** — The top row is lopsided. The greeting card is wide and nearly
empty (a date, a greeting, a clock), while the weather card on the right carries
a place, a big temperature, a condition, a chart and a footnote. At 1280px that
is 854px of mostly air next to 350px of dense content, and the row is 251px tall.

**Options built** (tried behind a ⚙ switch, or `?top=`):
- **One card** (`unified`): greeting and clock across the top, the weather as one
  line under the greeting ("54° Partly cloudy · San Francisco · No rain expected
  · Wind 6 mph"), the day's temperature as a slim band across the full width, and
  a single scene behind it all with the sun or moon. 227px tall at 1280px.
- **Three tiles** (`trio`): greeting, clock and a slim weather tile (temperature,
  condition, place, a sparkline) as three even tiles. 140px tall at 1280px. The
  weather footnote is dropped in this one.
- **Classic**: the layout it started as, unchanged (now a choice, not the default).

**Why these** — Each moves weight to the left and shrinks the right. One card
keeps everything in one place and gives the scene a stage; three tiles is the
calmest and shortest, at the cost of three separate boxes.

**How it was built** — The temperature chart became its own component in three
sizes (full, a wide band; a sparkline for the tiles was dropped with them), and the
weather card now uses it too, so scrubbing works the same everywhere. On a phone the one-card version swaps the
band for the normal chart, and the tiles stack.

**Round two (One card chosen)** — Two notes: the temperature chart wasn't
pretty, and the card felt squished at the top. Chart: a smooth curve (monotone
cubic, so it never overshoots) with a soft accent-tinted fill, the hours already
gone drawn dimmer than the hours ahead, a dashed line and a gently pulsing ring on
"now", and just "68°" and "48°" beside the high and the low (the time moved into
the hover readout), flipped away from the "now" dot when they'd collide. The
labels moved off the top of the plot so the curve uses the full band height. Card:
30px above the date and 34px at the sides (was 20 and 26), more space between the
rows, the moon and the sun moved clear of the clock. Roughly 277px tall at 1280px
(classic 251px): taller on purpose. Added a preview-only `?now=14.5` to see the
page at another hour, which is how daylight was finally checked.

**Decision** — One card wins and is now the default top row. Classic stays as a
choice under ⚙ **Top row (One card / Classic)**; Three tiles was dropped (its code,
styles and the switch value are gone; a saved "trio" preference just falls back
to One card). `?top=classic` and `?top=unified` still work for a quick look. The
`?now=14.5` preview (which hour the page pretends it is) stays too, for checking
how the scenes look at other times of day.

## 2026-10-30 — Two layers of scenery: the page behind, the weather card in front

**Problem** — Moving the weather scene to the whole page backdrop (the Scene
background) took it out of the weather card. The card is where the moon, the
stars, the sun and the rain used to sit front and centre, and with the card
frosted over the page they just read as more background.

**Decision** — Two layers, with a clear rule. The page keeps its large,
ever-moving background (stars, meteors, sunbeams, rain, clouds) that changes
with the weather and the time of day. The weather card gets its own scene back,
up front: moon and stars at night, sun by day, rain and clouds in bad weather.
For now it is the only card with one. In Scene mode the weather card is nearly
opaque (93%, the other cards stay at 60%) so its scene is its own and doesn't
double up with the page's behind it. Background: Plain is unchanged (only the
card scene, solid cards); Motion: Still hides both; Glass surfaces keep the card
translucent.

**Alternatives considered** — Letting the page scene show through the weather
card as before (it read as background, not as the card's picture); a bigger
moon and sun in the card (the earlier size is what was liked); adding a scene
to every card (busy; the point is that the weather card is the one hero).

**Follow-up** — The first version drew the moon (and, by day, the sun) in both
places, so there were two moons. Rule now: the sun and the moon belong to the
weather card alone; the page background never draws them. The page keeps the
things that are atmosphere rather than a subject (stars, meteors, sunbeams,
rain, snow, clouds, fog). Checked across weather and time of day: the moon
appears only in the card on clear nights, the sun only in the card on clear days.

**Second card** — The greeting card now gets a scene of its own as well, the
same idea: stars on a clear night, clouds, rain, snow and wind in bad weather,
a faint warm glow by day, and never the sun or moon (those stay the weather
card's). Like the weather card it is nearly opaque in Scene mode so its picture
is its own. Both cards read from one component with a "celestial" switch.
Matrix checked for clear/cloudy/rain/snow by day and night on all three layers.

**Tradeoffs** — Stars still appear twice on a clear night (a few in the page
margins, a few inside the card), by design. The weather card is the one card you
can't see the sky through. Morning and evening still use the same
day or night scene; a dedicated dawn and dusk look is a possible next step.

## 2026-10-29 — Task Assist, on our own AI model

**Problem** — Todoist's menu has "Task Assist", its AI helper for a stuck task.
Todoist doesn't expose it to other apps, but the dashboard already has an AI
model set up (a campus chat API) for reply drafts.

**Decision** — The menu's Task Assist (marked Beta) offers three asks about the
task, each with a one-click way to apply the answer:
- **Make it actionable:** a clearer title, shown next to the old one → "Use this
  title".
- **Break it down:** 3–6 next steps with checkboxes → "Add N subtasks". They're
  created as real Todoist subtasks, in order.
- **Give me tips:** 3–4 specific tips → "Add to notes" (appended under "Tips:").

"Try again" asks once more. Each answer is a suggestion; nothing is written
until a button is clicked.

**Reasoning** — These are the three things you actually want from AI when a task
won't move: say what it is, split it up, or get unstuck. Every result maps to
an ordinary task write, so it rides on routes that already exist and are
already guarded.

**Safety (same rules as the other AI routes)** — `guardAi` (fails closed,
same-origin only, an hourly cap). Only the task's title, notes and project name
are sent. The model's JSON is checked on the server: lengths and counts are
capped, list markers stripped, duplicates dropped. The task text is marked as
data, not instructions. The menu item appears only where the AI is set up
(`DashboardData.ai`), so never on the public demo. Tested end to end with the
real model on a temporary task, applied for real, then deleted.

**Alternatives considered** — Free-form chat about the task (open-ended, and
harder to validate); auto-applying the suggestion (breaks the human-click
rule); matching Todoist's exact Assist prompts (not public, and these three
cover the job).

**Tradeoffs** — Each ask is a model call (~2–3s here) and counts toward the
hourly cap. Subtasks of a task due today only show on the dashboard if they
match its task filter themselves.

## 2026-10-29 — Todoist's own right-click menu on tasks

**Problem** — Right-click opened the full task editor, which is a form: fine for
editing notes, heavy for the quick things right-click is for (push to tomorrow,
bump the priority, move it, delete it). The user lives in Todoist, so the menu
their hand expects is Todoist's.

**Decision** — Right-click now opens a copy of Todoist's task menu at the pointer:
- Edit (opens the existing editor) and Go to project.
- Date shortcuts: Today / Tomorrow / This weekend / Next week / No date, plus a
  "•••" panel with natural-language entry and a day picker. The option matching
  the current date is hidden, as in Todoist.
- The four priority flags.
- Deadline, Reminders, Move to… (projects and their sections, with search),
  Duplicate, Copy link to task, and Delete (with a confirm).

Todoist's keyboard shortcuts work while the menu is open: E, ⇧G, T, Y and 1–4,
D, V, ⇧⌘C, ⌘⌫ / Delete, plus the arrow keys. Each write closes the menu only
once Todoist confirms it.

**Reasoning / details that matter**
- **Moving a date keeps the repeat.** Todoist's shortcuts move one occurrence of
  a repeating task and keep its time of day. A plain "due = tomorrow" would wipe
  the "every day 3pm" rule, so the server reads the task and sends a Sync
  `item_update` with the same repeat string and a new date. One-off tasks are
  set by text, so Todoist names them the way the app does ("Oct 31 3:00 PM"),
  not with a bare ISO date.
- **Four flags, not three.** The dashboard's own priority merges P2 and P3. The
  menu writes Todoist's P1–P4 directly (`todoistPriority`).
- **Duplicate copies on the server.** It copies date (and repeat), labels,
  priority, deadline, duration, notes, project and section.
- Checked end to end against Todoist with temporary "ZZ temp test" tasks, all
  deleted afterwards.

**Alternatives considered** — Keeping the editor on right-click (a form where a
menu is expected); a shorter menu with only dates and priority (the user asked
for Todoist's, and the rest is cheap once the plumbing exists).

**Tradeoffs / open questions**
- **Reminders** opens the task in Todoist. Reminders need the Sync API and
  Todoist Pro, so they aren't set here.
- **Task Assist** isn't Todoist's own AI, which Todoist doesn't expose through
  its API. Our model stands in for it (next entry).
- Duplicate doesn't copy subtasks.
- Todoist's undo toast after a change isn't copied; the date is one more
  right-click away.

## 2026-10-29 — Right-click a task to edit it

**Problem** — The task editor opened only on a click on the task's text.
Right-clicking a row, the habit from Todoist and most desktop apps, brought up
the browser's own menu instead, which has nothing useful for a task.

**Decision** — A right-click anywhere on a task row (checkbox included) opens
the same editor, anchored where a click would put it. There's no separate
context menu: the editor already holds every action (priority, due date,
project, delete, focus).

**Alternatives considered** — A small Todoist-style context menu with quick
actions (a second surface to keep in sync with the editor); leaving the browser
menu (a dead end on a task).

**Tradeoffs** — The browser's menu (copy, inspect) is no longer available on task
rows. Text can still be selected and copied from the editor.

## 2026-10-29 — Earlier events take a firm pull, not a button or a flick

**Problem** — With past events tucked away, two things brought the morning back
too easily. A standing "↑ Earlier today · 7 events" pill sat over the calendar
all day, which was chrome for something you rarely want. And any upward scroll
at the top revealed it, including the momentum of a flick that just happened to
reach the top. So the past popped back without you meaning to ask for it.

**Decision** — The pill is gone as a standing control. Scrolling up past the top
now meets resistance: the hours give way a little (up to 36px), and "Earlier
today · N events" fades in as a hint, in proportion to how hard you're pulling.
Only a firm, continued pull opens it: about 450px of upward wheel travel without
a pause, or a 120px touch drag down. Let go or pause (220ms) and it springs back.
Momentum that carries a scroll up to the top doesn't count, so a pull has to be
a fresh gesture made while already at the top. The hint stays a real button, so
it shows when focused and the keyboard still has a way in.

Hard to get out, easy to get back: once the morning is open, scrolling back down
to where the tucked view started tucks it away again. When "That's the day" has
the whole calendar, that point is the bottom. There's no extra resistance going
back, and the view doesn't jump. Before this, the only ways back were "Now" or a
quiet minute, so the scene you had scrolled away from seemed stuck off.

**Reasoning** — Same idea as pull-to-refresh: the extra effort is a signal of
intent, and the give plus the fading hint tell you something is there and how
far along you are. That answers "is there more above?" without a permanent pill.

**Alternatives considered** — A plain delay (feels broken, no feedback);
counting scroll events (depends on the device; a trackpad sends dozens per flick,
a mouse one per notch); keeping the pill but smaller (still chrome); removing
the reveal entirely (Show in ⚙ is too far away for a quick look back).

**Tradeoffs / open questions** — The thresholds are tuned by feel on one mouse
and trackpad. A very slow, pause-y pull resets and never opens, which is
intended, but could surprise someone. ⚙ Past events → Show still turns tucking off.

## 2026-10-29 — Calendar blocks use your Google Calendar colors (in our palette)

**Problem / trigger** — The owner color-codes events in Google Calendar, but the dashboard
ignored it. Every block was colored by our own guess at its kind
(meeting/focus/personal), so nearly everything showed as "personal".

**Decision** — Read the color Google already sends, but don't paint it verbatim:
- **Source:** an event's own `colorId` (Google's 11 event colors), else its
  calendar's `backgroundColor` from the calendar list we already fetch, snapped by hue
  to the nearest family.
- **Family names, not hex:** each becomes a family (tomato, flamingo, tangerine,
  banana, sage, basil, peacock, blueberry, lavender, grape, graphite), painted in our
  own `--ev-*` shades, lighter in dark mode.
- **Where it shows:** block bars and tints in both Styles, and the week strip. Kind
  still drives the labels.
- **Scope:** no new OAuth scope; `calendar.readonly` already covers it.

**Reasoning** — The owner asked for "colors adjacent in the same style", not Google's
exact ones. Google's palette is heavier and more saturated than the page. Mapping by
family keeps the meaning (red is red) while every block still sits in the dashboard's
palette and contrast rules. Checked against live data: today's events are all on a
calendar set to `#cd74e6`, which maps to grape. No event had its own color today.

**Alternatives considered** — *Use Google's hex directly*: it clashes with the
palettes and needs per-color contrast work. *Keep kind colors*: loses information the owner
deliberately curates.

**Follow-up: a legend.** In use, a day where every event came from one account
(the school account) read as "all the same color". The colors were right, just unexplained.
The calendar now has a one-line legend under its header naming each connected
calendar with its dot:
- **Personal:** the primary Gmail calendar.
- **School and lab:** the other accounts, named by their domain.
- **Evergreen 26F:** a shared team calendar, by title.
- **Left out:** Google's holiday calendars.

A rename in Google wins. A legend beats per-block account labels, since blocks are
often too short to fit one. The owner then chose colors per account (Personal yellow, work teal,
Evergreen green, classes blue). That's a dashboard-only override,
`GOOGLE_CALENDAR_COLORS`, keyed by calendar id or legend name. It lives in env, not
code, so personal calendar names stay out of the repo, and Google Calendar's own
colors are left alone.

**Tradeoffs / open questions** — Hue snapping can land a borderline calendar color on
a neighboring family; for example `#16a765` reads as sage rather than basil.
Blueberry, peacock and lavender bring blue back into light mode, but only when the owner
chose those colors.

---

## 2026-10-29 — Experiment: a "Clean" style borrowed from Todoist

**Problem / trigger** — After the task card was made to mirror Todoist, it became the
calmest part of the page. The owner wanted to try that feel everywhere: not Todoist's
colors, but its clean structure, spacing and type.

**Decision** — A ⚙ **Style** setting (`settings.look`, `?look=clean`): Cards (default,
unchanged) or **Clean**, a scoped layer (`.morning--clean`) that applies the task row's
ingredients page-wide:
- **Type:** one sans family with bold sentence-case headings (no spaced capitals,
  no display face on titles, greeting or clock). Regular-weight body text with grey
  metadata; counts as plain text, not pills.
- **Lines and markers:** hairlines instead of tinted tiles. A thin colored bar is the
  only category marker, on attention items (red/amber/grey) and calendar blocks (by
  kind).
- **Controls and surfaces:** quiet text buttons instead of pills, and flat cards with a
  hairline and no shadow.
- **Week strip:** plain columns split by hairlines, today named in the accent.

Works with both light palettes and dark.

**Reasoning** — The Todoist look works because it removes encodings: one color cue per
row, one weight for content, labels that read like words. Applying the same rules to
the other cards keeps them consistent without copying Todoist's palette. As a setting
it's cheap to compare side by side and to drop.

**Alternatives considered** — *Make Clean the new default straight away*: too big a
change to make without living with it. *Copy Todoist's exact visuals* (white page, red
accent, system font): the owner asked for the style, not the brand.

**Follow-up (same day): Todoist's lightness, not just its layout.** In use, light
mode read too dark: muddy amber labels, brown-grey bars, heavy secondary text.
Todoist keeps text neutral and only moderately dark, and puts bright color on
small marks. So light mode now splits **marker** colors from **text** colors:
- **Markers:** new `--mark-*` tokens (negative, warning, neutral, meeting, focus,
  personal) in bright Todoist-like hues, e.g. red `#D1453B` and orange `#EB8909`,
  used only for bars, dots and very light tints. Dark maps them to its existing
  bright semantics.
- **Secondary and faint text:** eased back to Todoist-like greys, about 6:1 and 5:1.
  The earlier 7–8:1 overshot.
- **Attention labels:** neutral grey, red only for a real problem.

Calendar markers then went brighter still: muted taupe/plum/sage read dull,
especially since most events are "personal". In light, both palettes now use
Okabe–Ito hues, picked because they stay distinct for colorblind viewers: mint
`#2FB38F` for personal, orchid `#CC6FB0` for meetings, and orange for focus. Block
tints are 11% (16% for the event happening now).

This walks back part of the "daylight standard" entry. Contrast still clears AA,
but readable no longer means as dark as possible.

**Tradeoffs / open questions** — Experimental; local only. Popovers (task/event
editors, settings) keep the Cards styling for now. If Clean wins, fold it into the base
styles and delete the toggle rather than maintain two looks.

---

## 2026-10-29 — A choice of light palettes, and a lighter weather curve

**Problem / trigger** — Two notes from using Clean daylight:
- **The header looked "burnt".** The temperature curve's shading (an accent gradient
  at 26%) and its full-charcoal 2px line read heavy on the off-white card.
- **The sage/teal accent.** The owner wasn't sure about it, and wanted the earlier
  "Desert clay" direction available as an option.

**Decision**
- **Curve (light only):** shading drops to 12% (`--curve-fill`), and the line ahead
  of now uses the secondary ink at 1.75px, with the past half-faded.
- **New setting:** ⚙ **Light palette** (`settings.lightPalette`): Clean daylight
  (default) or **Desert clay**, which uses:
  - sand canvas `#F4ECE2` and linen cards `#FCF8F3`;
  - espresso ink, secondary text 7–8:1;
  - terracotta accent `#A04A28`;
  - wine-crimson urgent `#9E2A3A`, kept apart from the terracotta;
  - olive "someday", plum meetings.
- **Clay with Glass:** the sky tint turns apricot and meetings turn pastel plum, so
  no blue survives. Glass with Clean daylight is unchanged; the owner liked it as is.
- **Dark:** unaffected by either choice.

**Reasoning** — The accent is the most personal part of a palette, and the decision
wasn't converging. A setting lets the owner live with both instead of us flipping a global
default back and forth. Clay is a scoped layer: tokens on `:root` via `:has()`, so
popovers follow, and only while light is showing, so dark never changes.

**Alternatives considered** — *Just swap the accent to terracotta in Clean
daylight*: a terracotta accent on cool off-white looked pasted on; the palette needs
warm neutrals around it. *An accent color picker*: open-ended colors break the
contrast guarantees each palette was checked for.

**Tradeoffs / open questions** — Two light palettes to maintain. Any new light-only
hardcoded color needs a clay counterpart (noted in CLAUDE.md). Todoist rings keep
Todoist's colors in both.

---

## 2026-10-29 — The task card looks like Todoist

**Problem / trigger** — Side by side with the Todoist app's Today view, our task
card read like a different list:
- **Priority:** we showed "Urgent"/"Normal" pills. We also collapsed Todoist's four
  priorities into three, so P2 and P3 tasks looked identical.
- **Project:** shown as a chip.
- **Dates:** "Today" was repeated on every row.

The owner lives in Todoist, so the mismatch made the dashboard slower to read, not faster.

**Decision** — Mirror the app's row:
- **Priority:** a check ring in Todoist's own P1–P4 colors (red, orange, blue, grey;
  Todoist's brighter set in dark), driven by a new `Task.todoistPriority`.
- **Project:** "Project / Section" right-aligned, with the project's own color on the
  `#`. Sections and project colors are now fetched, fail-soft.
- **Dates and deadlines:** a deadline shows with a target icon in red. The due date
  shows only when it says something today doesn't: a time, or a late date in red.
- **Layout:** hairline dividers between rows, regular-weight names, and sorting
  P1→P4 like the app.

**Reasoning** — Recognition over invention: one glance should map a row here to the
same row in Todoist. The priority pill duplicated what the ring color already says,
so dropping it also removes noise.

**Alternatives considered** — *Keep our pills, just recolor them*: still two
encodings of one fact, and the P2/P3 merge would remain. *Restyle the whole
dashboard like Todoist*: the calendar and attention strip aren't Todoist's, and
copying one app's look everywhere isn't the goal.

**Tradeoffs / open questions** — Two exceptions to house rules, both scoped to this
card:
- **Blue in light:** Todoist's P3 ring is blue. It's Todoist's meaning, not decoration.
- **Divider lines:** the other list rows still have none.

The editor still offers three priorities (Urgent/Normal/Someday), so it can't set P3
directly. Subtask counts (Todoist's "0/1") aren't shown, since that needs a parent/child
fetch.

---

## 2026-10-29 — Clean daylight: a new light palette, not a retint

**Problem / trigger** — After three rounds of warming the old light palette (cream,
espresso, moss), the owner still found it "odd". Each fix nudged the same family of
colors, and the result read muddy rather than calm:
- Cream cards sat on a cream canvas, and translucent cards let peach sky and cloud
  blobs smudge through.
- Contrast and shadow fixes were too subtle to see.
- Separately, Daylight was going dark at noon on a bright afternoon (now sun-based;
  see the "theme follows the day" entry).

**Decision** — Replace the light palette outright. The owner chose "Clean daylight" from
three previewed directions (the others were "Desert clay": sand and terracotta; and
"Blush morning": blush and plum).
- **Base:** soft off-white canvas `#F6F5F1` and cards `#FFFEFB` (never pure white).
- **Text:** charcoal ink `#24262A`, with neutral greys for secondary (7.8:1) and
  faint (6:1) text.
- **Color:** a sage accent `#4F725C`; plum for meetings and "someday"; amber and red
  stay as warning and urgent; no blue anywhere.
- **Depth:** one neutral soft shadow for cards and a deeper one for popovers.
- **Sky:** in light, the page sky is a faint sun glow with pale neutral clouds, and
  cards are 94% opaque, so the weather never smudges through.
- **Dark:** unchanged.

**Reasoning** — The warm retints kept fighting the old palette's assumptions;
starting over let light be designed for daylight on its own terms, which the
light-UI checklist recommends: off-white base, grays tuned for legibility, color
only where it carries meaning. Every text/background pair was contrast-checked
before it went in.

**Alternatives considered** — *Keep tuning the cream palette*: three rounds showed
diminishing returns. *Desert clay*: warm and characterful, but terracotta sits close
to the urgent red. *Blush morning*: soft, but pink-on-pink lowers hierarchy in a
dense, data-heavy page.

**Tradeoffs / open questions** — This supersedes the "warm light theme" entries
below (canvas, accent and sky values), though their principles still apply:
daylight-grade contrast, two shadow levels, visible states, no blue. Light and dark
now share almost no colors; the dashboard has two palettes, not one with a dark
variant.

---

## 2026-10-29 — Light theme, held to a daylight standard

**Problem / trigger** — With the warm light theme in place, the owner shared a light-UI
checklist (Focotik, "How I Design Light Theme UI") to check it against. We already
met most of it: off-white base, semantic tokens, warm greys, no weights under 400.
Three points didn't hold up:
- **Contrast:** secondary and faint text was AA-compliant but near the floor, and
  the article's own cautionary tale is gray text that passed WCAG yet was unreadable
  in daylight.
- **Depth:** cards were separated only by 1px outlines.
- **States:** the row hover was a cool 4.5% grey that vanished on cream, and the
  selected priority chip relied on a pale tint alone.

**Decision** — Light only; dark is untouched.
- **Daylight contrast:** `--ink-soft` to `#594938` (7–8:1) and `--ink-faint` to
  `#665441` (about 6:1). That leaves headroom for the up-to-40% contrast loss of a
  bright room.
- **Two shadow levels:** `--shadow` (cards: a barely-there umber lift) and
  `--shadow-pop` (the four popover shells, which float). Both are warm and soft, not
  grey, and dark sets both to none.
- **Visible states:** row hover is a warm 6.5% (10% when pressed). Selected chips
  (priority, and the add-task due chips) get a soft border in their own color plus
  bold text, so they still read with color removed. Checked with the article's
  grayscale test.

**Reasoning** — These fix what changes daily use: reading the page in a bright room,
seeing what's hovered, telling what's selected. The rest of the checklist was already
true, so nothing was added for its own sake.

**Alternatives considered** — *Keep shadows off and darken the borders*: the article
names harsh outlines as the thing to avoid, and darker lines on cream read busier
than a soft lift. *Raise contrast in dark too*: dark isn't read in daylight, and its
text tokens already sit well above AA.

**Tradeoffs / open questions** — This reverses the 2026-10-27 "no card shadow" call,
in light only. It's a deliberate split: depth by shadow in light, by tone in dark.
Faint text is now closer to secondary text (6 vs 8:1), so hierarchy leans more on
size and weight.

---

## 2026-10-29 — A warm light theme

**Problem / trigger** — Trying "By time" put the light theme in front of the owner
every morning, and it read harsh: a near-white page, near-black text, and on
overcast days a cool grey-blue sky behind everything with grey calendar blocks.
Not the warm, calm morning the experiment was for.

**Decision** — Warm the light theme itself: cream canvas `#F3E6D3`, parchment
cards `#FCF6EC`, espresso ink `#2B2118` with warm browns for secondary text.
In light mode the page sky uses sunrise tones (apricot/peach) instead of
grey-blue for clear, overcast and rainy weather, the drifting clouds are a warm
sand instead of grey ink, and "personal" calendar blocks sit on the warm
surface with a slate edge instead of a slate fill. Teal accent unchanged. Dark
is untouched.

**Reasoning** — One light palette, not a separate "morning" one: anyone on
Light or on System in daylight gets the same warmth, and there's no third token
set to keep in sync. The text tokens were picked by contrast first (ink 14.6:1,
ink-soft 6.2:1, ink-faint ≥4.5:1 on the card surfaces), so warmer doesn't mean
harder to read.

**Alternatives considered** — *A morning-only palette for "By time"*: more
distinctive, but two light themes to maintain and the plain Light option would
stay harsh. *Recolor "personal" events to a warm hue*: the blue / amber / slate
triad is chosen to stay apart for colorblind viewers; a warm clay sits too
close to both amber and the red "negative" color, so the slate edge stays.

**Follow-up (same day): no blue in light.** On the cream, every blue still
jumped out — the teal accent (date, Now, curve dot, week bars), the "someday"
priority, the slate-blue "Waiting" label and meeting blocks. In light only:
accent → moss `#4E6A2C`, someday priority → plum `#7A4E6E`, meetings → muted
plum `#7A5A70`, neutral → warm grey `#665A4E`; all ≥4.8:1 on the warm surfaces.
Dark keeps teal and its blues — they sit well on near-black. The calendar's
colorblind spread holds: plum (meetings), moss (focus) and warm grey (personal)
still differ in both hue and lightness. Teal stops being "the" brand color;
each theme now has its own accent.

**Tradeoffs / open questions** — Supersedes the 2026-10-27 canvas `#F4F1EA`.
The weather card's own little scene and the glass surface layer weren't retuned;
if Glass is turned on in the morning it may want the same pass.

---

## 2026-10-29 — Experiment: the theme follows the day ("By time")

**Problem / trigger** — The dashboard is opened first thing in the morning and
again through the afternoon and evening. One fixed theme fits neither end well:
the dark theme feels heavy at 8am in daylight, the light one glares at night.
The owner wanted to try a light, airy page in the morning that hands over to the
current dark theme once the afternoon starts.

**Decision** — A fourth Appearance option, **By time** (`theme: "timed"`):
light from 5am until a "Dark from" hour (default **noon**, editable in ⚙ right
under the option), dark from then until 5am. The server resolves it per render
from the viewer's local hour (`shownTheme()` in `settings.ts`), so every card,
popover and the page background flip together, and the existing one-minute
auto-refresh carries the switch over without a reload. Opt-in; System stays
the default.

**Reasoning** — Resolving on the server reuses the whole light/dark token
system as it is — no third palette to keep in sync, no client clock that could
disagree with the server's "now". The hour is the user's to set because
"afternoon" is personal (noon for some, 3pm for others). `?now=9` / `?now=14`
previews either side.

**Alternatives considered** — *Switch at sunset* (data is already there): but
the ask was specifically "afternoon", and sunset swings by ~3 hours across the
year. *A gradual blend of the two palettes through the day*: prettier, but every
token pair would need an in-between that still passes contrast — far more work
for an experiment. *A brighter, separate "morning" palette*: possible next step
if the existing light theme doesn't feel light enough.

**Update (same day): follow the sun, not the clock.** In use, noon was wrong —
the page went dark at 12:35 on a bright afternoon (The owner's real location is on
Eastern time). "Dark when it's dark out" is what was meant, so the option is
now **Daylight**: light from today's sunrise to today's sunset for the viewer's
location (the weather slice already has both), dark otherwise. The "Dark from"
hour is gone — the sun replaces it, and it tracks the seasons for free.

**Tradeoffs / open questions** — The flip is a hard cut at the minute
boundary, not a fade. Before 5am it's dark, which assumes nobody wants a light
page in the small hours. Worth living with for a few days before deciding
whether it becomes the default.

---

## 2026-10-29 — Bug hunt: edits that vanished, writes any site could trigger, and a DST blind spot

**Problem / trigger** — A deliberate sweep of the whole app for things that
would bite in real use rather than in a demo. The ones that changed behavior
(pure fixes are in git):
- Typing a note or a new name in the task/event editor and then pressing Esc
  or clicking outside **silently threw the edit away**: fields save on blur,
  and closing removed the card before focus ever left the field. Confirmed by
  turning the fix off and watching no save go out.
- Every write route (add task, delete event, trash mail…) answered **any
  website open in the same browser**. On `localhost:3000` nothing sits in
  front of the app, so a page could post a form at it. Only the AI routes
  checked the origin.
- Changing an event's time in the editor sent a reschedule **per keystroke**
  ("1", then "10" for 10:00) — racing PATCHes that could land out of order.
- Deleting or completing from an editor **closed the card before the server
  answered**, so a refusal (a read-only shared calendar) looked like success.
- An event that started yesterday or runs past midnight is drawn clipped to
  00:00/24:00; dragging it, or touching its times, would have **saved the
  clipped times** and cut the real event short.
- The settings panel saved the *resolved* settings, so visiting `/?theme=dark`
  once and then changing density **froze "dark" into your saved prefs**; and a
  "Day starts" after "Day ends" was saved and broke the calendar outright.
- The settings card (and any popover taller than 400px) was placed too low and
  **ran off the bottom of a short window**, with no way to reach its last
  fields.
- On a DST change day (this Sunday, Nov 1) the calendar's day window started at
  1am, so a **midnight–1am event would have been missing**.
- The never-send guard missed Gmail's upload-form send path and batch requests.

**Decision** —
- Closing a popover (outside click, Esc, ×) blurs the focused field first, so
  an edit in progress is saved, never dropped.
- One shared check (`rejectCrossSite`, `src/lib/request-guard.ts`) on every
  write route: requests from another site get a 403. The disconnect link still
  works when typed into the address bar, but not from a link elsewhere.
- Reschedules wait until the date/time fields settle (~0.7s), then send once;
  a pending one is still sent if the card closes.
- Destructive actions (delete, complete) close the card only after the server
  agrees; otherwise the error shows in place.
- Clipped events can be opened and renamed but not dragged or re-timed, with a
  line saying to change their times in Google Calendar.
- The settings panel merges each change into what's already stored; the hour
  fields bound each other, and a bad stored day window falls back to defaults.

**Reasoning** — Every one of these is a case where the app said one thing and
did another: it looked saved and wasn't, looked deleted and wasn't, or looked
like *your* dashboard while answering anyone. For a tool that writes to your
real calendar, tasks and inbox, quiet failure is worse than a visible error.
Saving on close (rather than asking "discard changes?") matches how the editors
already behave — every field auto-saves — so close is just one more way of
leaving a field.

**Alternatives considered** — A "Save" button on the editors (more explicit,
but contradicts the auto-save pattern every other field follows); blocking
cross-site requests with a CSRF token (stronger in theory, but the same-origin
check already covers browsers and needs no state); making clipped events fully
editable by fetching their real start/end (more code for a rare case — Google
Calendar is one click away via "Open in Calendar").

**Tradeoffs / open questions** — A script with no browser headers (curl) still
passes the origin check by design; on the private deployment, Vercel's
protection is what gates that. The Anthropic day note (when that key is set)
is still regenerated on every 60-second refresh — fine on cost today because
the key isn't set, but it should be cached before it is.

---

## 2026-10-29 — "That's the day" waits for the evening; meteors by night, sunbeams by day

**Problem** — Two things. The goodnight scene appeared the moment the last
meeting ended, which in mid-afternoon is premature and made the calendar feel
like it had given up on the day. And the page-wide background, though pretty,
was static apart from twinkling stars; the wish was a little life that comes
and goes without demanding attention.

**Decision** — (1) The scene, its "That's the day." text and the hours sliding
away now only happen from the wind-down hour: ⚙ **Wind down at**, 9pm by
default, the same hour that already turns the day note to "wind down" and stops
Plan suggestions. Before it the calendar is just hours and events (with blank
scroll room, no scene). Setting it to midnight turns the scene off. No new
setting: one "when does my day end" knob. (2) On a clear night, five faint
shooting stars cross the page, each on its own 21–47 second cycle and visible
for a second or two, so on average one every ~6 seconds with no pattern. On a
clear day, two slow bands of golden light drift across the page, each on a
61 or 83 second cycle and visible for roughly a quarter of it, so there are
often none and sometimes one or two. The shooting stars are kept out of the sections: every card is cut
out of the meteor layer, so a meteor vanishes as it passes behind one and is
only seen in the margins and the gaps between cards. They fall diagonally; some
start in a margin and fly in behind the cards, others start behind the cards and
come out into a margin, so each is seen on its way in or out. Both are part of the page-wide scene only
(⚙ Background: Scene; Motion: Still hides them) and are invisible, not just
paused, under reduced motion.

**Alternatives considered** — Tying the scene to clock time only (wrong when an
evening event is still ahead, so it still needs "nothing left" as well); a
separate "scene starts at" setting (two settings for one idea); denser meteor
showers or rays on a fixed beat (busy, and the point is that it's not always
there); animated sun rays in the weather card too (the page is where the
ambience lives).

**Tradeoffs** — Before wind-down there is no "Plan tomorrow" button, since it
lives in the scene; it appears with the scene. With the scene off, an
evening calendar has a plain dark tail instead of the little hills. How much of a
meteor you see depends on the window: with wide margins about half of each
streak (checked at 1600px wide), in a narrow window about a fifth, because the
cards nearly fill it; no part of one is ever visible inside a card. A louder
version (seven meteors with glowing heads, a third beam) was tried and rolled
back as too much. I checked the animation frames by stepping them
to mid-flight, not by watching them play.

## 2026-10-29 — When the day is done, "That's the day" covers the whole calendar

**Problem** — With a day window ending at midnight, the calendar still showed
the last empty hours (11pm, 12am) as a plain grid above the scene, so the scene
looked like a card tacked onto the bottom instead of the calendar's whole
state. It only filled everything in a window that happened to end at 10pm.

**Decision** — When nothing is left today (every event is over, or the day has
no events and the window has run out) the remaining hours slide away and the
scene fills the entire calendar under the header. The "↑ Earlier today"
pill and scrolling up still bring the day back, and "Now" returns to the scene.
While anything is still ahead the calendar is unchanged: hours and events, with
the scene at the bottom.

**Alternatives considered** — Keeping the empty hours over a full-bleed scene
(hour labels and lines on the scenery looked cluttered); showing the scene by
clock time only (wrong when an evening event is still ahead); a fade instead
of the slide.

**Tradeoffs** — Once the last event ends you can't draw a new event for later
that night without first revealing the day (tap the pill). The "now" line is
hidden when the day is done; it has nothing to point at.

## 2026-10-29 — Calendar and tasks are only as tall as they need to be

**Problem** — The calendar/tasks row was a fixed 78% of the window. With the past
tucked away and four tasks, that left a large empty block under both cards.

**Decision** — The row is as tall as its content needs, up to the old limit
(78% of the window, 780px), and the two cards always match. In practice the
calendar sets the height: the hours left in the day plus the end-of-day scene.
Mid-afternoon it reaches the limit and scrolls; in the evening it shrinks (about
470px at 8pm, 430px late) and the page below moves up. While the morning is
opened the card keeps the height it had, so revealing it doesn't push the rest
of the page down. The "That's the day" block is sized from the calendar's
measured visible height and is never taller than it, so scrolled to the very
bottom it is always whole (it was cut off when the card was shorter than the
height it had assumed); in a tight space its text compacts: subtitle first, then
a smaller title, then the title goes and the button stays. And it fills: the
scene is the last thing in the calendar and takes every pixel left under the
hours to the bottom of the card, so when the tasks column makes the row taller
than the calendar needs (or no hours remain, late at night) there is no empty
strip under it. Also fixed: the
"Earlier today" pill's box collapsed to zero
height, so its border and hover drew a thin line above the text.

**Alternatives considered** — Making the tasks list fill the extra space (it
would need filler content); a fixed shorter row (still wrong at both ends of the
day); letting the card grow when the morning opens (the page jumped 250px).

**Tradeoffs** — The page below shifts by about an hour of calendar (56px) each
hour as the evening comes in, animated with the same slide. The scene sets a
floor (about 240px) so a nearly-empty evening is still not tiny. If tasks are
few the tasks card still has blank space at the bottom whenever the calendar is
taller; the cards match, they aren't each filled.

## 2026-10-29 — The calendar tucks the past away

**Problem** — By mid-afternoon the top half of the day view was meetings that
were over, taking the room that "what's next" should have. The calendar already
landed on now, but with the line 40% down you were still looking at four hours
of history by default.

**Decision** — By default the calendar starts at the hour before the hour
before now (so one to two hours of the recent past stay in view), and everything
earlier sits above the top edge, unreachable until you ask. Scrolling up at the
top reveals the whole morning, or tap the small "↑ Earlier today · 7 events"
pill; the view doesn't jump when it opens. "Now", or a quiet minute, tucks it
away again. The slide at each new hour is animated. A long meeting that began
before the visible top keeps its title in view. New ⚙ **Past events: Tuck away /
Show** setting, Tuck away by default; Show restores the full day with now 40%
down. The calendar only ever draws today, so there is no previous day to hide;
the evening after the last event it shows the last hour or two and the
"That's the day" scene.

**Alternatives considered** — Just moving the scroll position (the past would
still be one flick away and still counted in the scrollbar); deleting past
events from the page (no way back, and the week strip and Plan tomorrow need
them); fading past events (still takes the space); hiding at exactly one hour
(the hour grid would slide continuously instead of once an hour).

**Tradeoffs** — The first screen shows less of the day's story; the pill is the
only hint that anything is above, so it is always there when there's something
to see. Drag and draw keep working because positions are computed from the
hidden offset (checked: the 8:00pm line gives 20:00). The earlier "now near the
middle at night" rule only applies in Show mode; in Tuck away the line sits an
hour or two from the top and the end-of-day scene fills the rest.

## 2026-10-29 — The weather scene becomes the whole page's background

**Problem** — The starry night, sun, rain and clouds only lived inside the weather
card, but the dashboard sits on a second screen all day, and that is where the
ambience is wanted: across everything, not in one rectangle.

**Decision** — The same scene now fills the viewport behind the whole page
(fixed, so it doesn't scroll away): more stars, a bigger moon or sun tucked in
the top-right corner, more rain and snow, and a soft sky-coloured gradient that
follows the weather (night blue, day sky, rain slate, cloud grey, snow pale). To
let it show through, cards turn lightly frosted (60% surface, a 3px blur) while
it's on. New ⚙ **Background: Scene / Plain** setting, Scene by default; Plain
restores the old look (scene only inside the weather card, opaque cards). Motion
→ Still turns the scene off entirely, as before. With Glass surfaces it layers
with the existing sky tint.

**Alternatives considered** — Opaque cards with the scene only in the gutters
(on a narrow window you'd see almost nothing); fully glass cards by default (the
existing Glass surface, more transparent, but it reads as a different theme);
scene only in the header card (the goal was the whole page); a heavier blur
(it erased the stars behind cards, which was most of the effect).

**Tradeoffs** — Text now sits on a faintly moving background: the cards stay 60%
opaque and the scene is dim, but rain streaks and stars do pass behind text. The
fixed animated layer plus backdrop blur on every card costs GPU on weak
machines; I couldn't measure frame rate in the test pane, so Plain and Still are
the escape hatches. In light theme the night gradient washes the cream a little
purple-grey. Weather sets which scene you get, so on a grey day the background
is quiet.

## 2026-10-29 — The calendar becomes editable; the empty tail of the day becomes "That's the day"

**Problem** — The calendar could only be read. Moving a meeting, stretching it or
adding one meant opening Google Calendar. And the blank scroll room I'd added
below the last hour (so "now" can sit mid-view at night) was dead space.

**Decision** — Drag an event to move it, drag its bottom edge to resize it, or
drag across an empty stretch (or just click it) to draw a new one and type a
name. Everything snaps to 15 minutes, shows the new time while you drag, and
saves only when you let go; a refused save snaps the event back and says why.
The blank tail now holds a small night scene (a lit house under the moon) with
"That's the day.", a line about tomorrow ("6 events · 1 task") and a "Plan
tomorrow →" button that opens tomorrow's agenda and tasks in a card (the same
view the week strip's day panel uses).

**Alternatives considered** — Edit only through the existing detail card (slow,
what we had); a "move to…" time picker (no direct manipulation); Plan tomorrow
as a second calendar column (steals width from today); a streak or stats widget
for the end-of-day space (needs data we don't track).

**Tradeoffs** — Drag is mouse and pen only: on touch, tapping still opens the
detail card, because capturing touch would break scrolling the calendar.
Rescheduling a guest-invited event doesn't notify guests (the write uses
Google's default), and an event on a calendar shared read-only can't be moved,
so you get the error. Recurring events move one occurrence, as before. A drag
onto an overlapping time is allowed; lanes recompute after the save.

## 2026-10-29 — Calendar polish after a day of use: quieter, with a real "Now" button

**Problem** — Using the previous round: the teal sheen sweeping across the clock
digits was distracting; the breathing "Free · 1h" band wanted attention for
information nobody asked for; the "Now" button only appeared after scrolling and
its arrow pointed the wrong way (it showed where you were, not where it would
take you); and late in the evening the now line sat in the bottom half of the
calendar with nothing left to scroll.

**Decision** — Removed the clock's glow and sheen (the seconds still tick in, the
colon still pulses) and removed the Free band. "Now" is a permanent button in the
calendar header; its arrow shows the direction of travel (↑ when the present is
above, ↓ when below, none when you're there). Added scroll room below the last
hour so the now line can always be brought to 40% down, even at 9pm.

**Alternatives considered** — Keeping the band but fading it (still decorative);
a floating button (hides content, easy to miss); top padding too, so the line
could sit mid-view at 6am (blank hours before the day starts looked broken).

**Tradeoffs** — A late evening shows a blank stretch under the last hour. At the
very start of the day the line sits near the top. The ripple and glow on the now
line stay: they're the one always-on signal that the page is live.

## 2026-10-28 — Ambient motion: a weather scene and a live clock

**Problem** — The dashboard is meant to sit on a second screen all day, but
it was static: nothing said "this is live" at a glance, there was no clear
time anywhere (only a "Refreshed 10:05pm" footnote), and the weather card was
a number and a line. A screen you glance at needs something that moves a
little and tells you the time without reading.

**Decision** — Two additions, both quiet. (1) A **weather scene** behind the
weather card: rain falls, wind streaks glide, a sun breathes with slow rays
(moon and twinkling stars at night), snow drifts, fog banks slide, storms get
a faint flash. Wind adds streaks on top of any sky at 15+ mph. Driven by a new
`Weather.sky` (kind + wind) mapped from the WMO code Open-Meteo already
returns. (2) A **clock card** beside the weather: big time with a pulsing
colon and live seconds, a day rail (now vs. your day window) with a pip that
moves, "X left in your day", and "Now / Next: <event> in 25m".

**Reasoning** — The scene is pure CSS (no canvas, no JS loop), so it costs
nothing after render and the browser throttles it when the tab is hidden.
Particle positions come from index math, not `Math.random()`, so server and
client markup match. The clock reads the dashboard's own timezone (not the
browser's) so it can't disagree with the agenda, and it hydrates from the
server's time first, then takes over. Everything stops under
`prefers-reduced-motion` and under ⚙ Motion → Still, because an always-on
screen must be easy to quiet.

**Alternatives considered** — A canvas particle system (prettier, but a
constant JS cost on a screen that stays open all day); a full-page weather
backdrop (bigger effect, but it would sit behind every card and hurt
legibility); putting the time inside the greeting card (no room, and it hides
the one thing the second screen is for).

**Tradeoffs / open questions** — Motion is decorative, so it is kept low in
opacity: legibility wins over spectacle. `?sky=rain&wind=20` previews any
scene without waiting for weather (only the animation changes). Day/night uses
sunrise and sunset, so the sun only shows while it is actually up. In demo
mode the clock is frozen at the sample time so it stays consistent with the
sample agenda. Unverified: how it feels after hours on a real second screen.

## 2026-10-28 — Greeting and clock merged into one card

**Problem** — The clock card sat beside the greeting, so the top row was three
boxes (greeting, clock, weather) and the greeting card ended up with a lot of
empty space next to a small clock card.

**Decision** — One card: greeting, date and day note on the left, the live
clock (time, day rail, Now/Next) on the right behind a thin divider. Weather
stays its own card, since it carries the scene. Below 1040px the weather drops
under it; on a phone the clock stacks under the greeting.

**Reasoning** — Same content, one fewer box: "what's today" and "what time is
it" are the same glance. Nothing was removed.

**Alternatives considered** — Moving the clock into the weather card (crowds
the temperature curve and the scene); keeping three cards (the status quo).

**Tradeoffs / open questions** — The greeting card is a little denser. The
clock is still a separate component slotted into the greeting card, so it can
be moved again cheaply.

## 2026-10-28 — Greeting card: drop "Shape of the day", add a sun line; the time breathes

**Problem** — The day note ("8h 5m before X — focus on Y") restated what the
calendar header and now-line already say, and the seconds sweep line under the
time was decoration the user liked less than the earlier breathing motion.

**Decision** — (1) Remove the "Shape of the day" note from the card. (2) Add
one quiet line under the greeting that the calendar *doesn't* say: where the
sun is. By day, "2h 10m of daylight left · sunset 7:48pm"; at night, "Sun is
down · sunrise 6:24am", with a small breathing warm or cool dot. (3) Replace
the sweep line with a slow breathing of the time itself (opacity and a soft
accent glow over 6s), keeping the pulsing colon.

**Reasoning** — One home per fact, again: schedule belongs to the calendar,
the time to the clock, and what's left over for the greeting card is the sky.
It ties the card to the weather scene and the sky tint without repeating
either.

**Alternatives considered** — Task counts ("3 due today") — also on the task
card; week number or day-of-year (trivia); a daily quote (noise); moon phase
(nice, small, a candidate for later).

**Tradeoffs / open questions** — The card is emptier and shorter. The day
note's AI call still runs on the server and `/api/summary` still serves it; it
is just not shown, so that token spend could be removed too. ⚙ "Day note"
voice now does nothing visible.

## 2026-10-28 — Greeting card: date back to the top left

**Decision** — The date label returns to the top left, above the greeting, as
in the reference; the light graded time stays on the right with its minute
sweep. On a phone the order is date, greeting, note, then the time.

**Reasoning** — The user wanted the reference's reading order back on the left
while keeping the time where it was. The right side is now just the time.

**Tradeoffs / open questions** — On a phone the time lands at the bottom of
the card, which is less glanceable than at the top; revisit if the phone view
matters.

## 2026-10-28 — Greeting card, fourth composition: light, graded time on the right

**Problem** — The pill (third composition) was tidy but small and boxed; the
112px version (second) was too loud. The user asked for something in between,
in a different style.

**Decision** — Greeting and day note on the left. On the right, a stacked
block: the date label above a 48–60px time in a lighter weight, with the
digits fading softly from full ink to about half at the bottom, and the
minute-sweep hairline beneath. No box, no divider. On a phone the date and
time move to the top and the greeting follows.

**Reasoning** — Slightly bigger than the pill, but quieter than the hero
version: lighter weight and a gradient make it feel like part of the card's
type rather than a widget. The date belongs with the time, so it moves over.

**Alternatives considered** — The three earlier compositions (each one commit
back, to compare or revert).

**Tradeoffs / open questions** — The gradient lowers contrast a little at the
bottom of the digits. Fixed one bug on the way: the blinking colon was an
inline-block, which the gradient text clip does not paint through, so it
vanished; it is plain inline now.

## 2026-10-28 — Greeting card, third composition: time as a compact badge

**Problem** — The second composition made the time 112px, which overpowered
the greeting and turned a welcome into an instrument panel.

**Decision** — The greeting leads again at its original size. The time becomes
a small pill on the date line, top right (36px digits, tiny seconds and am/pm,
the minute-sweep hairline along the pill's bottom edge). Day note beneath, as
in the reference. On a phone the pill stays beside the date.

**Reasoning** — Glanceable without dominating: the time is still the one
element that moves, but the card keeps its human tone. Putting it on the date
line pairs the two time facts (date, clock).

**Alternatives considered** — The two earlier compositions (one and two
commits back, to compare or revert); time inline after the greeting.

**Tradeoffs / open questions** — Smaller digits are harder to read from across
a room than the 112px version. If that matters on the second screen, nudge the
badge up a size rather than reverting.

## 2026-10-28 — Greeting card, second composition: time on the left

**Problem** — The first composition (greeting left, time right, note below)
worked but still felt like a header row plus a footer strip.

**Decision** — Swap and scale: the time is the hero on the left, up to 112px,
with the date above it and the seconds hairline below. The greeting and day
note sit to its right, vertically centred. Whitespace separates them; no
divider. On a phone it stacks: date, time, greeting, note.

**Reasoning** — Reading order follows importance on a second screen: what
time is it, then a human sentence about the day. One block of type per side
makes the card feel composed rather than assembled.

**Alternatives considered** — The previous composition (greeting-first, kept
one commit back to compare or revert); time centred above both.

**Tradeoffs / open questions** — The greeting is no longer the biggest thing
in the card, which changes the tone from welcoming to instrumental. If that
feels cold, revert to the previous commit.

## 2026-10-28 — Greeting card composition: time as the hero

**Problem** — With the clock reduced to the time, the merged card still read
as two things side by side: a left block and a small clock behind a divider.

**Decision** — One composition. Top line: date and greeting on the left, a
large time on the right, bottom-aligned so they share a baseline. Under the
time, a hairline that fills across each minute (a seconds sweep). The day note
sits beneath, full width. No divider, no "Right now" label. On a phone the
time stacks under the greeting.

**Reasoning** — The time is the one number you read from across a room, so it
gets the scale; the greeting and note read up close. The sweep line is the
only decoration and doubles as proof the clock is live.

**Alternatives considered** — Time centered above the greeting (pushes the
greeting down); a circular seconds ring around the digits (busier, harder to
fit beside the greeting).

**Tradeoffs / open questions** — The card is a bit taller. Judged by eye at
three widths, not on a real second screen yet.

## 2026-10-28 — Clock shows only the time

**Problem** — Under the time, the clock repeated things the calendar already
says (the next meeting), asserted something not quite true ("your day starts
at 6am" is just a display window, not the user's schedule), and drew a day
progress bar that duplicated the calendar's now-line.

**Decision** — The clock is just the time: big digits, live seconds, am/pm,
a softly pulsing colon. "Where am I in the day" and "what's next" belong to
the calendar, which already has the now-line, the Now/Next status and the
current-event progress.

**Reasoning** — One home per fact. A glance at the top should answer "what
time is it" and nothing else; repeating the calendar elsewhere adds noise and,
in the "day starts" case, a claim we can't back up.

**Alternatives considered** — Keeping the rail but dropping the text (still
duplicates the now-line); keeping Next (duplicates the calendar header).

**Tradeoffs / open questions** — The right side of the card is sparser; the
time is a little larger to hold it.

## 2026-10-28 — Ambient motion, round two: calendar states, refresh pulse, sky tint

**Problem** — After the weather scene, the rest of the screen was still
static. The calendar showed *where* events were but not where you are in
them; nothing proved the page was still refreshing; and the weather's mood
stopped at its own card.

**Decision** — Three small, informative motions. (1) **Calendar:** the
now-line glides on its own between server refreshes; past events fade, the
current one breathes with a thin progress bar, and one starting within 15
minutes pulses slowly. (2) **Refresh pulse:** the footer's "Refreshed" stamp
flashes once each time the 60s auto-refresh lands. (3) **Sky tint:** a slow
colour wash behind the glass cards that follows the sun (night blue, dawn
rose, day sky, dusk amber), eased between sunrise and sunset.

**Reasoning** — Each one answers a glance-question: "where am I in the day",
"is this live", "what time of day is it". The tint only exists with glass
surfaces (solid cards would hide it) and ⚙ Motion on. "Now" is shared through
one `useNowSeconds` hook (dashboard timezone, quantised: 15s for the
calendar, 60s for the tint) so nothing re-renders every second but the clock.

**Alternatives considered** — Pulsing the attention strip's urgent items
(skipped: an alert you can't dismiss nags on an always-on screen); a canvas
sky (constant JS cost); a progress ring per event (too busy).

**Tradeoffs / open questions** — Fading past events trades a little legibility
of history for focus on what's ahead. The tint is deliberately faint,
especially in dark mode. Only checked at night (everything past): the
now/soon states and day/dusk colours were verified by forcing classes, not
by waiting for them.

## 2026-10-28 — Email to task, and an expanded week

**Problem** — "What did I miss?" ends in a dead end: an email that needs doing
(not replying) either sits on the pending list forever or gets re-typed into
Todoist by hand. And the week strip says how *busy* each day is but not *with
what*, so planning ahead still meant opening Google Calendar. (Draft reply, the
first thing asked for, already existed: it saves to Gmail drafts and never sends.)

**Decision 1: "Make task" on each email.** A panel with three editable fields
(title, priority, due date) and an optional "Fill in from the email" button where
the AI reads the message and proposes them. Nothing is written until "Add to
Todoist". The task is created with Todoist's structured fields (priority, due
date, a description linking back to the email), not its typing shortcuts like
`p1` or `tomorrow`, so what you see in the fields is exactly what is saved.
"Take this email off my list" is on by default and hides it for 30 days in this
browser only.

**Decision 2: expanded week.** The week strip gets an Expand button. Open, it
becomes a calendar-style grid: each day's tasks in a row, all-day events as
banners, then timed events as blocks on an hour grid (overlaps side by side). The
compact strip stays the default; the same data feeds both, with no extra requests.

**Reasoning** — The AI is a convenience, not a dependency: without it the panel
still prefills a sensible title ("Reply to Dana: Q3 budget") and works. Spending
tokens only on a click matches Draft reply. Because email text is untrusted, the
model's reply is reduced server-side to three checked fields (title cut to 140
characters, priority forced to 1 to 3, due date accepted only if it is a real
date between today and a year out); instructions inside an email can't do
anything else. Taking the email off the list is local (the email in Gmail is
untouched), consistent with Wait a day.

**Alternatives** — Letting the AI add the task directly (rejected: a wrong
guess lands in the real task list); using Todoist's natural-language string
(rejected: shortcuts misparse, e.g. a task about "p1 results"); archiving or
labelling the email in Gmail when a task is made (rejected: a write to a
different system the user didn't ask for); clickable events in the week grid
(skipped for now: the day view already has the full detail popover).

**Tradeoffs / still unproven** — "Off my list" is per browser, so a second
device still shows the email until it is moved or trashed. Verified a real task
write (priority, due date, description) and deleted the test task; the AI fill was
not exercised on real mail because the configured model had been withdrawn by the
provider (see the model note in the PR).

## 2026-10-28 — Click a day: its agenda and tasks, in a small panel

**Problem** — The week strip shows how busy each day is, and the expanded grid
shows all seven days at once, but there was no way to look at *one* day: its
agenda beside its tasks, without the noise of the other six.

**Decision** — Each day tile in the compact strip is a button. Clicking one
highlights it and opens a panel under the strip: the day's agenda on the left
as a vertical time grid like Google Calendar's day view — hours down the side,
blocks sized by duration, overlaps side by side, all-day banners on top — and its tasks on the right
(priority dot, name, due time), with a one-line summary ("6h booked · 5 events
· 0 tasks"). Click again, or Close, to put it away. Informational, like the
rest of the week; empty and not-connected states say so.

**Reasoning** — "What does Thursday look like?" is the real question the
strip raises. The panel answers it in place, from data the week already
fetched (no new requests), and leaves the compact strip as the default.

**Alternatives considered** — A plain agenda list for the left column (the
first version; the user asked for a calendar view, which matches the main
calendar and reads gaps better); opening the event popover per row (the week's
events don't carry details, and it would need another fetch); making the
expanded grid's column headers clickable (the grid already shows every day);
a side drawer (heavier for a glance).

**Tradeoffs / open questions** — Events and tasks inside the panel are not
clickable yet. Built on a combined experiment branch: the ambient work, plus
the email-to-task + expanded-week branch it depends on for the data.

## 2026-10-28 — Needs attention now matches the glass cards

**Problem** — With glass surfaces on, the Needs attention strip looked flat
and darker than every other card.

**Decision** — It is not built from the shared `.card` class (it has its own
`.attn`), and the glass layer only styled `.card`, so it kept the opaque solid
look. The glass rules (and the reduced-transparency fallback) now cover
`.attn` too.

**Reasoning** — A new surface type had been added without being added to the
list of things the material applies to; the fix is to name it there, not to
restyle the strip.

## 2026-10-28 — Hard guardrail: the app never sends email

**Problem** — AI can draft replies, so there must be no way for the app to
send one. The rule ("drafts only") was true of the code but nothing enforced
it, and Google's `gmail.modify` scope (needed for Trash and Move) technically
allows sending, so the OAuth scope can't be the guarantee.

**Decision** — Two code-level locks. (1) Runtime: every Google call goes
through `googleFetch`, which now refuses any Gmail send endpoint
(`messages/send`, `drafts/send`) before the request leaves. (2) Build time:
`scripts/check-no-send.mjs` scans the source for send endpoints and
send-capable scopes, and runs before every `next build` and with `npm run
lint`, so a deploy fails if such code is ever added.

**Reasoning** — The person said they never want mail sent from here, only
drafted. A promise in a comment isn't a guardrail; a thrown error and a failed
build are. Two layers because one catches a future bug at runtime and the other
catches the change before it ships.

**Alternatives considered** — Dropping to a narrower scope (no scope allows
Trash/Move but not send, and `gmail.compose` is itself send-capable); relying
on code review (no review on a solo project); UI-only protection (hides the
button, not the capability).

**Tradeoffs / open questions** — The guard is only as strong as "all Google
calls use `googleFetch`" (already a project rule). Someone could still edit the
guard away; it is a seatbelt, not a lock against the owner.

## 2026-10-28 — The calendar stays on "now" and is never still

**Problem** — Five small frictions on a screen that is left up all day: the
calendar sometimes wasn't showing the present (you scroll, then it stays
scrolled); with no event in progress the calendar did nothing at all; the thin
progress bar under the current event read as a loading bar; the "sun is down /
sunrise" line under the greeting told you nothing you act on; and the clock had
a breathing effect so faint it was invisible.

**Decision** — (1) The calendar lands on now (40% down), shows a "↑ / ↓ Now"
button whenever the now line is off screen, and drifts back by itself after a
quiet minute or when the tab returns. (2) The now line always glows and its dot
sends out a slow ripple. (3) Free time now is drawn as a softly breathing band
from the now line to the next event, labelled "Free · 1h 20m". (4) The progress
bar is replaced by a faint shade over the elapsed part of the current event. (5)
The sun line is removed. (6) The clock gets a soft glow, a teal sheen that
sweeps across the digits every nine seconds, and a seconds digit that ticks in.

**Alternatives considered** — Auto-scrolling the page itself to the calendar
(jarring, steals scroll); following now continuously (the view would move while
you read); keeping the bar but restyling it; a spinning/pulsing clock face.

**Tradeoffs** — The free-time band is real information (how long you have), but
it adds a colored area to a calm screen; it hides under 10 minutes. The calendar
card can still sit below the fold on a short screen when the weather card stacks
above it: that is a layout question, not fixed here. All motion respects
reduced-motion and the ⚙ Motion "Still" setting.

## 2026-10-28 — Creating a task uses the same form as editing one

**Problem** — Existing tasks had a full Todoist-style editor (priority, due,
project, labels, deadline, duration, notes), but a new task, from "+ Add task"
or from an email, only got a name box (and, for email, priority + date). Making
a task meant creating a stub, then reopening it to finish.

**Decision** — One shared `NewTaskForm` with the editor's fields and look, used
by both entry points. "+ Add task" opens it in a popover; the email's "Make
task" embeds it, still with the optional AI fill (name, priority, date), the
source link prefilled in Notes, and "Take this email off my list". Nothing is
written until Add.

**Alternatives considered** — Create-then-open-the-editor (two writes, a stub
task if you bail); a one-line quick-add with Todoist shorthand (fast but
hides the fields).

**Tradeoffs** — More fields before the first task, so Enter in the name box
still adds immediately. Todoist rejects a duration on a date-only due, so the
server retries without it and the form hints that a due time is needed.

## 2026-10-28 — One copy of an event shared across calendars

**Problem** — An invitation that lands on your calendar and on a calendar shared
with you (e.g. a partner's) came back once per calendar, so the same meeting
showed twice on the day view and the week strip.

**Decision** — Drop duplicates by `iCalUID` + start time (Google's own "same
invitation" id; start is in the key because a recurring series shares one uid).
Calendars are sorted owner → writer → reader → free/busy first, so the copy that
survives is the one you can edit and delete.

**Alternatives considered** — Matching on title + time (would merge two genuinely
different events with the same name); showing both with a "shared" badge (more
UI for something nobody wants to see twice).

**Tradeoffs** — Events without a uid are never merged. If two calendars hold
genuinely separate events with an identical uid and start, one is hidden.

## 2026-10-28 — Retry the Google token refresh when the connection drops

**Problem** — Production still logs occasional Google "fetch failed … other
side closed" errors after the read retry shipped. That retry deliberately
skips anything that isn't a GET, and the token refresh is a POST, so it was
the one Google call with no second chance.

**Decision** — The retry helper takes an `idempotent` flag. The refresh-token
grant sets it, so a dropped connection there is retried once. The one-time
authorization-code exchange does not, and neither does any write.

**Reasoning** — Repeating a refresh is harmless (Google just returns another
access token), whereas repeating a write could duplicate an event or draft and
repeating the code exchange would fail because the code is single-use. The
flag keeps the "never repeat a write" rule intact and makes the exception
explicit and local.

**Alternatives considered** — Retrying every POST (unsafe); leaving the
refresh alone and accepting the occasional blank page (what we had).

**Tradeoffs / open questions** — Unproven until real traffic: it fixes the
refresh path only, so some "fetch failed" errors may remain from elsewhere.

## 2026-10-28 — Week strip: one request per calendar instead of a burst

**Problem** — The retry above did not stop the production errors; they got
louder (25 to 79). Each page load produced a burst of about seven "other side
closed" resets to Google within milliseconds, once a minute (the auto-refresh).
The pattern matched the week strip, which called the full per-day agenda reader
for six days at once: roughly 6 days x 5 calendars = 30 simultaneous event
requests per refresh. A retry cannot fix a burst that is itself the problem.

**Decision** — `getWeekAgendas` asks each calendar for the whole six-day range in
**one request**, then splits events by day (an event spanning days is clipped to
each, same clamping as today's agenda). 6 days across 5 calendars is now 5 event
requests (verified by a temporary counter), and week-ahead data is cached for 5
minutes instead of 1 because it changes slowly. If the read fails, every day
shows "No calendar" instead of the page failing. The strip showed identical
numbers before and after on live data.

**Lesson (for the retro)** — I shipped a fan-out of parallel calls without
measuring its cost against a service with connection limits, then shipped a fix
(retry) for the symptom before confirming the cause. The real signal came from
reading the log *shape* (one burst per request, ~7 failures in 20ms), not the
error count. Check the multiplier on any new "just call it N times" pattern.

**Alternatives** — A concurrency limit on the six calls (keeps 30 requests);
fetching the week less often only (hides the cause); dropping the week strip
(loses a feature people liked).

**Tradeoffs / still unproven** — A very busy week is capped at 250 events per
calendar. Whether this clears the errors is unproven until production runs it:
check the "fetch failed" count in Vercel runtime errors (it was 79).

## 2026-10-28 — One retry for dropped Google connections, reads only

**Problem** — Production logs showed 25 intermittent "fetch failed" errors to
Google since late September (timeouts and "other side closed" resets). Each one
makes that page load fall back to the sample-data marker even though Google was
fine a moment later. The week strip adds six more Calendar reads per load, so the
exposure was about to grow.

**Decision** — `googleFetch` repeats a request **once** (after 300ms) when the
connection itself fails, but **only for reads** (GET/HEAD). Writes are never
repeated, nothing is retried if the caller aborted, and an HTTP error response
(401 refresh aside, which already existed) is returned untouched. The logic lives
in `src/lib/google/retry.ts`.

**Why reads only** — A write whose connection dies may already have been applied
by Google; repeating it could create a second calendar event, a second Gmail draft
or a duplicate label. A failed write should surface as an error the person can
retry on purpose; a failed read is invisible and free to repeat.

**Alternatives** — Retry everything (rejected: duplicate-write risk). Retry on 5xx
too, or several times with backoff (not needed for the failure seen; adds latency
to every slow page). Add idempotency keys to writes (more work than the problem
warrants today).

**Tradeoffs** — A request that fails twice still fails, now ~300ms later. The
Google token refresh call (in `oauth.ts`) is not covered. Whether this cuts the
error rate is unproven: check the "fetch failed" count in the Vercel runtime
errors over the next weeks.

## 2026-10-28 — Experiment: vertical calendar beside today's tasks (bottom area only)

**Problem** — The horizontal day arc reads differently from the calendar people
already know (Google Calendar's day view), so every glance costs a little
translation. And the bottom area split attention three ways (tasks, plan,
replies) when the daily loop is narrower: "what is my day, and what do I need to
do in it?"

**Decision (experiment branch)** — Everything at the top stays exactly as it was:
greeting and day note, weather, the attention strip (with its email actions) and
the week strip. Only the lower area changes: the day arc and the three columns are
replaced by a **vertical day calendar** (hours down the left, events sized by
duration, overlapping events side by side, a line at the current time, opens near
now) next to **Today's tasks**, each scrolling on its own. The Now/Next readout and
the Focus timer moved into the calendar header. Clicking an event or task opens
the same detail editors as before. "Needs a reply" (the list) and "Plan" are
**archived**: the components stay in the repo, just not rendered.

**Follow-up: calendar higher on the page** — With the week strip above it, the
calendar started 686px down (barely visible on a 900px screen). The week strip
now sits **below** the calendar and tasks (they start at 465px, about 435px of
them visible on first load). Rationale: the week is look-ahead context, the
calendar and tasks are what you act on, and the first screen belongs to action.

**A misreading worth recording** — The first version removed everything except the
two panels, reading "leave only these two" as the whole page. The intent was only
the bottom blocks. Lesson: when a layout request is ambiguous about scope, restate
which regions are changing before building.

**Why vertical** — It matches the Google Calendar mental model, makes length and
overlap obvious (height and side-by-side width), and pairs naturally with a task
list as two independent columns.

**Alternatives** — Keep the horizontal arc beside the tasks (wide-and-short
doesn't share a row with a list). Keep Plan for AI scheduling (archived for now;
its code and route remain).

**Tradeoffs / open questions** — With the reply list archived, replies are
reachable only through the attention strip's popover (it still offers Reply, Draft,
Wait, Move, Trash). "Plan with AI" is unreachable. Free-time labels and conflict
marks from the horizontal arc are not ported (side-by-side lanes show overlaps; the
strip still reports conflicts). The calendar sits below four rows of summary, so on
a short screen it starts below the fold: does it need to move up?

## 2026-10-27 — From a display to a decision tool (the one-page story)

*Read this first. It's the narrative for retros, a PM log and interviews; the
entries below it hold the detail for each decision.*

**Starting point** — A pretty, read-only morning dashboard: weather, tasks,
calendar and mail in eight equal cards. Good to look at, but it showed
information instead of helping decide anything.

**The user insight that reframed it** — Asked "what question should this answer
in five seconds?", the answer was "**what did I miss?**", and the screen stays
open all day on a second monitor. That made it an *ambient decision tool*, not a
morning summary, and it shifted the priority from aesthetics to function ("I
don't so much care about the aesthetics as the function").

**What we built, in the order of value**
1. *Attention strip* — conflicts, tight turnarounds, overdue tasks and replies
   in one row, each one click from action; a calm "Nothing missed" when clear.
2. *Act where you see it* — a reply item opens the emails with Reply, Wait a
   day, Move and Trash, instead of scrolling to a list.
3. *Day arc that reads time* — free gaps labelled, overlaps marked, a Now/Next
   readout.
4. *Look ahead* — a week strip of booked time and tasks due, "Heavy" in words.
5. *Protect time* — a local focus timer (arc block, tab title).
6. *AI that drafts and proposes, never acts* — reply drafts saved as Gmail
   drafts; a suggested schedule where each block needs its own click.

**Update 2026-10-28** — After living with it, the lower area was simplified: the
horizontal day arc and the Plan/Replies columns were replaced by a vertical,
Google-Calendar-style day view beside today's tasks (the week strip moved below
them so action starts higher). Replies stay reachable through the attention strip.
Scope was misread once ("leave only these two" meant the bottom blocks, not the
whole page), a reminder to restate which regions change before building.

**Decisions worth explaining in an interview**
- *Iterating the look in public.* Four passes: restraint (flat, warm) → an
  editorial experiment (huge headline) → pulled back ("reads like a landing
  page; this is a productivity tool") → pulled back again ("too bare, hard to
  look at") → calm cards. Lessons: a tool's first screen belongs to action, so
  nothing decorative may push content below the fold; and removing containers
  made scanning harder, not easier.
- *Aggregate, don't flood.* Overdue tasks are one strip line, not one per task
  (a backlog would bury everything else). Applied the metric-overload lesson from
  dashboard-design research: few items, each tied to a decision.
- *Human in the loop for every write.* AI never sends mail or books time; drafts
  go to Gmail Drafts, schedule suggestions need a Block click. Wait/snooze and the
  timer are local-only so nothing outside the dashboard changes silently.
- *Don't trust the model's output.* A server-side validator drops any suggestion
  that names an unknown task, overlaps, starts in the past, or doesn't fit a gap,
  and forces the task's own length. Email text is marked untrusted in the prompt.
- *Data minimization and key safety.* The key lives only in gitignored
  `.env.local` and server code; routes fail closed when AI isn't configured (so
  the public demo can't spend tokens), accept same-origin only, cap input/output
  and rate. Scheduling sends task names and gaps only (no mail, no event titles);
  drafting sends one email. Model choice is a privacy decision (school-hosted vs
  cloud), left to the owner.
- *Reuse over new permissions.* Gmail drafts work with the existing
  `gmail.modify` scope, so no re-consent. (An earlier answer to the user claimed
  otherwise; it was corrected once checked.)

**Bugs the real model exposed (and why test against the real thing)** — It
rejected a custom `temperature` (every AI call would have failed), and its token
budget includes hidden reasoning, so answers were truncated mid-JSON (empty
suggestions). Fixes: drop the parameter, raise budgets, and salvage complete
items from a cut-off reply. Mocked tests had passed both times.

**How I'd measure it (proposed; no data yet)** — Time from opening the page to
the first action; items cleared from the strip per day; share of drafts saved
unchanged vs edited vs discarded; share of suggested blocks accepted vs
dismissed; how often "Nothing missed" shows (is the strip too noisy or right?).

**Open questions / next** — Click a week day to load it in the arc; server-side
snoozes and timer so a second screen shares them; make the "heavy day" threshold
and the 30-minute task default settings; evaluate draft quality across models.

## 2026-10-27 — Restraint pass: warm neutral, flat cards, solid by default

**Problem** — The default look (frosted glass over radial color orbs, 22px
corners, a drop shadow on every card, a sky gradient behind the day arc)
competed with the content. The product is the schedule, not the chrome.

**Decision** — Warm neutral canvas (`#F4F1EA`) with off-white cards (never pure
white), hairline borders instead of shadows, corners 12/8/6px, a flat day-arc
band, and one accent (the existing teal). Surfaces now default to "solid";
Glass stays available under ⚙ → Surfaces. Added a global teal focus ring, and
draft Privacy and Terms pages linked from the footer.

**Alternatives** — Remove Glass entirely (rejected: it is a working opt-in
setting). Change the typefaces (rejected: Bricolage + Jakarta already give the
brand its own voice).

**Tradeoffs** — This intentionally departs from the verbatim reference tokens
(canvas, surface, line, ink, radii, shadow, light-mode band). Dark mode tokens
are unchanged. Legal text is a draft and needs a real review.

## 2026-10-27 — Editorial experiment: ruled sections, headline greeting, line-coded events

**Problem** — After the restraint pass every section was still the same boxed
card, and the saturated blue/amber event blocks out-shouted the greeting.

**Decision** — On Solid, cards lose their box and become sections under a 1px
ink rule with small uppercase titles. The greeting becomes a page-sized
headline directly on the canvas, and the day note is plain text. Calendar kinds
are told apart by line and tone, not hue: meeting = outlined, focus = accent
fill, personal = dashed. One block at the end of `globals.css`; delete it to
return to cards. Glass is unaffected.

**Alternatives** — Keep colored blocks but mute them (safer, less distinct).

**Tradeoffs** — Kind is no longer readable at a glance by color alone; the
legend carries the mapping. Less container structure means the headline and
rules do all the grouping work. Contrast of outlined blocks not formally measured.

**Follow-up (same day)** — The first cut of the editorial pass read as a
landing page: a 112px headline pushed the tasks, plan and replies below the
fold. For a productivity tool the work comes first, so the greeting is now a
normal 30–42px heading, section rules use the quiet `--line` color instead of
ink, and spacing is tighter. Rule of thumb going forward: nothing decorative
may push actionable content off the first screen.

**Second follow-up (same day)** — Ruled, unboxed sections felt too bare to
scan comfortably. Cards are back on Solid: flat, 1px border, 12px corners,
24px padding, no shadow, on the warm canvas. Events use a muted tint of one
quiet hue per kind (slate blue / accent teal / warm gray) with ink text, so the
day arc has color without saturated slabs. The compact greeting stays.

## 2026-10-27 — "What did I miss?": attention strip + a day arc that reads gaps and conflicts

**Problem** — The dashboard is left open on a second screen all day, and its
first job is to answer "what did I miss?". Eight equal cards made the viewer
hunt for it, and the day arc (the most-used part) showed events but not the
space between them or where they collided.

**Decision** — A "Needs attention" strip directly under the header lists, in
order: schedule conflicts, tight turnarounds (<10 min), overdue tasks (rolled
into one line so a backlog can't flood it) and replies (blocking first). Each
item jumps to its card. When nothing is wrong it says so in one quiet line. On
the arc: open stretches (≥20 min) are labelled "1h free", overlaps get a red
mark under the band, and a "Now / Next" readout sits in the header. All logic
is pure (`src/lib/attention.ts`) and uses only data already fetched.

**Alternatives** — Overdue ticks on the arc (rejected; tasks aren't calendar
events, see the earlier removal); one strip item per overdue task (rejected:
noisy); browser notifications (deferred: needs permission and adds noise).

**Tradeoffs** — Overdue means date-based only (a timed task earlier today is
not flagged). The strip counts replies as of the last server render, so a
trash/move updates it on the next refresh, not instantly.

## 2026-10-27 — Week strip and a local focus timer

**Problem** — A dashboard left open all day shows today only, so a heavy
Thursday is a surprise on Thursday. And the list of tasks never turns into
protected time.

**Decision** — *Week strip:* seven day columns (today + six), each a two-part
bar (booked hours, then tasks due at ~30 min each) with the numbers in words
underneath and "Heavy" spelled out at 6h+ of load, so nothing relies on color.
It reads six extra calendar days and one extra Todoist query, in parallel, and
fails to blank only itself. *Focus timer:* start from the arc toolbar ("Focus
25") or from a task's editor ("Focus on this", using its Todoist duration, 5–120
min). It shows in the arc header (pause / stop), as a dashed block on the band,
and in the tab title. State lives in this browser's localStorage only; nothing
is written to Google or Todoist.

**Alternatives** — Click a day to load it into the arc (deferred: the page is
server-rendered for today only). Writing the focus block to Calendar (rejected
for now: an unasked write; the Plan card's Block already does that
deliberately). Browser notifications at the end (deferred).

**Tradeoffs** — The 6h "heavy" line and the 30-min-per-task estimate are
heuristics, not settings. The timer is per-browser, so a second screen won't
see it. Week data costs six more Calendar reads per refresh (cached).

## 2026-10-27 — Attention items open the emails, with actions

**Problem** — Clicking "Blocking" or "Waiting" scrolled to the reply list and
left you to find the right emails. Seeing a problem and acting on it were two
separate steps.

**Decision** — Reply items in the strip now open a popover with just those
emails and an action on each: Reply in Gmail (opens the message), Wait a day,
Move… (labels, or a new one) and Trash (two-step). Dealt-with emails leave the
popover, the strip and the reply list at once; the popover closes when it is
empty. Non-reply items (conflicts, overdue) still jump to their card.

**"Wait a day"** is a local snooze: it hides the email from this dashboard for
24 hours, remembered in this browser only. It does not change Gmail (no label,
no archive), so the email is still in your inbox and returns on its own.

**Alternatives** — Scroll to the list and highlight the matches (the first
idea; the popover makes it unnecessary). Compose replies inside the dashboard
(deferred until the AI drafting work, which needs Gmail draft permission).

**Tradeoffs** — Snoozes are per-browser, like the focus timer, so a second
screen won't share them. A snooze that expires while the page is open is picked
up on the next load.

## 2026-10-27 — AI reply drafts (OpenAI-compatible model, saved as Gmail drafts)

**Problem** — The reply popover could open, snooze, move or trash an email but
not help write the answer, which is the slow part.

**Decision** — A "Draft reply" action in each email row (shown only when
`LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL` are set and Google is connected).
It takes an optional one-line steer ("say yes, suggest Thursday"), writes a
short first-person reply, and shows it in an editable box. "Save to Gmail
drafts" creates a threaded draft; nothing is ever sent from the dashboard. The
model is any OpenAI-compatible chat API, so it works with a campus chat API.

**Safety** — The key is read only in server code and never reaches the
browser; it lives in gitignored `.env.local` (and, if deployed, only in the
private deployment's env, never the public demo). The routes fail closed (400)
unless the model and Google are both configured, accept same-origin requests
only, validate the message id, cap input (6,000 chars of email body, 12,000
total) and output, and allow 30 drafts per hour. Errors never echo mail text
and nothing is logged. The prompt tells the model the email is untrusted and
not to follow instructions inside it; since the output is only a draft a human
reads, a malicious email can't make the dashboard act.

**Privacy** — Only the sender, subject and body of the one email being
replied to leave the machine, to the model's provider. Pick a model hosted by
the school (not a third-party cloud model) if that matters for a given inbox.

**Alternatives** — Auto-reply or send (rejected: too risky). A new Gmail scope
(not needed: `gmail.modify` already covers creating drafts, so no reconnect).

**Tradeoffs** — The hourly cap is in-memory, so it resets when the server
restarts. A draft is only as good as the model; it is written to leave
bracketed placeholders instead of guessing facts.

## 2026-10-27 — "Plan with AI": suggested schedule, confirmed one block at a time

**Problem** — The Plan card's suggestions are mechanical: highest priority
first, always at the start of a gap. It can't say why, can't spread tasks
across the evening, and can't weigh deadlines against effort.

**Decision** — A "Plan with AI" button on the Plan card sends the model only
task names, lengths, priorities, due dates and today's open gaps (no event
titles, no mail). It returns up to six suggestions, each with a time and a
one-line reason, shown as a "Suggested plan". Each row has its own **Block**
(the existing action that creates the calendar event) and a dismiss; nothing
is placed until that click, and the Todoist task is never changed.

**Safety** — The model's answer is never trusted: the server drops any
suggestion that names an unknown task, repeats a task, starts in the past,
doesn't fit entirely inside an open gap, or overlaps another suggestion, and
always uses the task's own length (never one the model picks). It uses the
same guards as drafting (both integrations configured, same-origin, hourly
cap, fail closed). Task names are marked as data, not instructions.

**Fixes found while testing against the real model** — It rejects a custom
temperature (removed), and its token budget includes hidden reasoning, so
budgets were raised (drafts too) and a cut-off answer now keeps the complete
suggestions that arrived before the cut.

**Alternatives** — "Block all" in one click (rejected: you asked to confirm
each). Letting the model choose durations (rejected: it would invent them).

**Tradeoffs** — Suggestions are a snapshot: after the day moves on, ones in
the past disappear, and Clear returns to the standard open-time view.

## 2026-10-07 — An expired Google sign-in says so, instead of showing sample mail

**Problem / trigger** — Gmail (and the calendar) went back to sample data
again. Google can reject the stored *refresh* token itself (`invalid_grant`:
revoked, or — while the OAuth consent screen is in "Testing" — expired after
7 days). The 401 self-heal from 2026-09-30 only covers a bad *access* token,
so this failure was swallowed and the cards just showed the generic "Sample"
tag, which reads like an outage rather than "you need to sign in again".

**Decision** — Dead-connection failures are now a distinct case
(`GoogleAuthError`: not connected, no refresh token, or `invalid_grant`).
`getDashboardData` reports it as `googleReconnect`, and on the Plan and
Needs-a-reply cards the amber "Sample" pill becomes a **Reconnect Google**
link to `/api/auth/google` (which already forces a fresh consent). Other
failures keep the plain "Sample" pill.

**Reasoning** — The marker should tell you what to do, not just that
something is wrong. Reusing the existing pill keeps the card chrome
unchanged, and one click replaces typing two URLs.

**Alternatives considered** — A banner across the page (louder than one
expired integration deserves); an automatic redirect to consent (surprising
on a dashboard that auto-refreshes every 60s); extending `SliceSource` with
a fourth state (touches every card for a Google-only concern).

**Tradeoffs / open questions** — The root cause for a Testing-mode consent
screen is the 7-day expiry; the real fix is publishing the OAuth app
("In production") in Google Cloud, after which this link should rarely show.

---

## 2026-09-30 — Glass surfaces, on by default with a Solid switch

**Problem / trigger** — Wanted the dashboard to feel cleaner and more
modern, in the style of Apple/Microsoft "material" glass UIs; shared NN/g's
*Glassmorphism: Definition and Best Practices* as the brief.

**Decision** — A glass layer on top of the reference stylesheet rather
than a rewrite of it: cards become frosted (translucent gradient fill,
28px background blur + saturation, a faint light edge and a top highlight
for thickness) over a soft, fixed ambient backdrop (mint / sky / peach
glows in light; deep green / blue / amber in dark). Popovers are more
opaque and blurrier. It's the default, with ⚙ → Surfaces → Solid
restoring the reference's opaque cards, and the OS's "reduce
transparency" / "increase contrast" settings forcing Solid automatically.

**Reasoning** — Straight from the article: glass needs something behind it
("glassmorphic elements stand out when placed in front of gradients"), so
the backdrop is part of the design, not decoration — and because we control
it, it stays calm, which keeps text contrast predictable ("if you have
control of what appears behind a translucent component, opt for simple
backgrounds"). Heavy blur because "more blur is better". Opacity kept high
(~60–80%) so the existing ink colors keep their contrast. Glass is applied
to surfaces only — the day arc, event colors and chips are unchanged — per
"best when utilized sparingly". The Solid switch and OS-setting fallback
are the article's "let users adjust transparency".

**Alternatives considered** — Restyling the reference CSS in place (loses
the clean separation that lets a design re-port still apply); glass on
every element including chips and event blocks (busier, and hurts the
calendar color language); a photo or animated backdrop (the article warns
busy backgrounds hurt readability and focus).

**Tradeoffs / open questions** — `backdrop-filter` costs GPU on large
blurred areas; fine on modern hardware, but a very old device may prefer
Solid. The ambient backdrop only shows in the gaps between cards and
through them, so the effect is deliberately subtle. `prefers-reduced-
transparency` isn't supported in every browser yet; where it isn't, the
Solid switch is the manual fallback. *Follow-up, same day:* extended to the
calendar at the user's request — event blocks became tinted glass (kind
color kept at ~88% so text contrast holds, a lighter top for sheen, a thin
inner light edge, a shadow in their own color, a light blur), overlap
strips got a frosted separator ring instead of the solid one, and the
daylight band became a translucent track. The band first went too pale on
the light glass card at ~58% opacity; raised to ~80% with slightly richer
stops so the time-of-day colors still read. *Then:* the tinted-glass blocks still
"looked a little weird" — saturated slabs with white text, just glossier,
clashing with the airy cards. Switched to how Apple Calendar / Fluent
style events on glass: a light tint of the kind color (~20–30%) over
frosted glass, a solid 3px color bar on the leading edge, and text in a
deep shade of the same color (a light shade in dark mode). The color
coding survives via the bar + tint + text hue; the blocks now read as
part of the glass. Solid mode is unchanged (reference colors). *And then:*
the blue/amber/slate kind colors themselves felt unappealing in glass.
Glass now uses a pastel triad — periwinkle meetings (#6C8EF0), apricot
focus (#EE9A4E), orchid personal (#D576AE), lighter variants in dark —
taken from the Okabe–Ito colorblind-safe palette (blue / orange /
reddish-purple) so the reference's "never red-vs-green" rule still holds.
Block text is a deep shade mixed toward black (58%) so even the apricot
holds 4.68:1 on its tint; the popover's kind label mixes toward --ink.
Solid mode keeps the reference colors. *Last tweak:* the orchid pink didn't land —
personal is now mint/teal (#3FAE95; #7FD6C1 in dark), Okabe–Ito's
bluish-green, still colorblind-distinct from periwinkle and apricot
(text 5.16:1 on its tint).

---

## 2026-09-30 — Wind down: no work after 9pm

**Problem / trigger** — The user didn't want the dashboard pointing at
work late at night ("focus on …" at 10pm).

**Decision** — A ⚙ "Wind down at" setting (default 9pm, 24 = off). From
then on the day note is a wind-down line in the chosen voice ("That's it
for today — time to wind down."; if an event is still running: "Last thing
on the calendar wraps at 10:30pm — then wind down.") and the Plan card
replaces its suggestions with "Done planning for today". Before it, free
time and Plan suggestions only run up to wind-down ("2h 15m free until
9pm"), so nothing gets scheduled past it. No AI call after wind-down.

**Reasoning** — A morning dashboard left open in the evening shouldn't
nag; the calendar countdown stays because events are commitments, tasks
aren't. Capping free time at wind-down keeps the numbers honest.

**Alternatives considered** — Hard-coding 9pm (user asked for a setting);
blanking the note entirely (a gentle line reads better than an empty box).

---

## 2026-09-30 — Day note: no more "unusually open day"; mail self-heals

**Problem / trigger** — Two things on the live dashboard: the note said
"Nothing scheduled and nothing urgent — an unusually open day" while a
task was still on the list, and the mail card showed sample emails.

**Decision** —
- The note only considered Urgent/Normal tasks; with just a Someday task
  left, it fell through to that line. Now it falls back urgent → normal →
  someday, and a truly empty list gets per-voice lines ("4h 35m free until
  10pm — your list is clear.", "Your list is clear — enjoy the evening.",
  "No meetings left and no tasks."). Briefly removed the "Shape of the
  day" label, then kept it — the user wanted new wording, not a new frame.
- Google had invalidated the stored access token before its recorded
  expiry; the app trusted the expiry and kept sending a dead token, so
  Gmail 401'd and the card fell back to sample mail. All Google calls now
  go through `googleFetch`, which refreshes and retries once on a 401.
- With mail live again, the inbox was only `vercel[bot]` PR notifications
  (Gmail marks them Important). Bot senders are now always dropped — they
  never need a reply — so the card honestly shows "Inbox is clear".

**Reasoning** — Each was the UI saying something untrue (an "open day"
with work left; "sample" mail on a connected account; bots "needing a
reply"). Self-healing auth beats a "reconnect Google" prompt because the
refresh token was fine.

---

## 2026-09-30 — The agenda becomes a Plan card

**Problem / trigger** — Once the day arc showed names, times and locations,
the agenda card was the same information twice. The question: what would
make that column genuinely useful?

**Decision** — A Plan card: a countdown to the next event, then today's
open gaps, each with Todoist tasks that fit, and one-click **Block** to put
a task on the calendar. Refined after first use:
- Block originally pre-packed suggestions back to back (5:20 / 5:50 /
  6:20), so blocking the third landed an hour out. Now suggestions carry no
  time; Block always uses the start of the gap (now, rounded up to 5 min),
  and the gap shrinks for the next one.
- "Up next" named the event; the arc already does that. It's now a
  name-free countdown ring (drains over the last hour; inside an event it
  shows time left).
- A blocked task vanished from the card and read as "marked done". Block
  only creates the event; blocked tasks move to a **Scheduled** list with
  **Unblock** (deletes just the event). Todoist is never written to.

**Reasoning** — It's the only card that connects tasks to time, which is
the actual morning question ("what do I do with the next hour?"). Each
refinement removed a mismatch between what the UI implied and what it did.

**Alternatives considered** — "This week" deadlines strip, quick capture,
habits/streaks, meeting prep, a focus timer — all still on the table; the
Plan card was the highest-leverage start.

**Tradeoffs / open questions** — Suggestions only draw from today's /
overdue tasks (the Todoist filter); no buffer around meetings yet.

---

## 2026-09-30 — One row style for tasks, mail and plan suggestions

**Problem / trigger** — Plan suggestions were soft rows that highlighted on
hover; tasks and emails were divider-separated lines whose names turned
teal on hover. Inconsistent, and the teal text read as unappealing.

**Decision** — One shared row style: rounded rows, no divider lines, a
neutral highlight on hover (a frosted white chip with a faint shadow in
glass, a light grey tint in solid) and no colored text on hover or
selection.

**Reasoning** — The row, not the text, is the interactive object; a
neutral lift reads as "this is clickable" without spending the accent
color, which stays reserved for state (today, active toggles, Block).

---

## 2026-09-30 — Rewording the shape-of-the-day note, with a voice setting

**Problem / trigger** — The fallback note's "… is the one thing worth
finishing" felt off.

**Decision** — Three voices in ⚙ → Day note: **Timely** (default — "3h 45m
free until 10pm — focus on **Task**"; "get started on" when the task's
duration won't fit), **Gentle** ("The rest of the day is yours. Start
with **Task**.") and **Plain** ("No meetings left; your top priority is
**Task**."). No quotes around task or meeting names; the task is bold.
The AI prompt follows the chosen voice and the same formatting.

**Reasoning** — Timely says something you can't get at a glance (real free
time, from the same math as the Plan card). Bold replaces quotes: long
task names in quotes read heavy, but bare names blur into the sentence
because they start with verbs.

---

## 2026-09-30 — Teal accent in glass mode

**Problem / trigger** — The site-wide accent (date, "shape of the day"
note, active toggles, links, location dot) was the reference's green; the
user wanted teal.

**Decision** — Glass overrides `--accent` / `--accent-tint` with teal
(#0B6F75 / #E2F2F3 light, #4DC3C4 / #163134 dark) and adds
`--accent-deep` for the note's text (the reference hard-codes a deep
green there). The ambient backdrop's green glow shifted to teal to match.
Solid keeps the reference green.

**Reasoning** — The accent carries small text, so it had to stay dark
enough: a first teal (#0E7A80) put the 10px "SHAPE OF THE DAY" tag at
4.43:1 on its tint, just under AA; #0B6F75 gets 5.9:1 on white and 5.1:1
on the tint (dark: 6.5:1). Scoped to glass, like the calendar palette, so
Solid remains a faithful fallback to the reference.

**Alternatives considered** — Changing the reference tokens globally
(simpler, but Solid would stop matching the design source); a brighter
cyan (reads more "teal" but fails contrast for small text in light mode).

**Tradeoffs / open questions** — Teal sits near the calendar's mint
"personal" color; they're different enough in lightness and use (text/UI
vs event fills), but worth watching. *Follow-up, same day:* the user
wanted teal everywhere, Solid included — the reference's accent tokens
(and its hard-coded deep-green note text) now carry the teal directly,
noted in the globals.css header as a deliberate divergence from the
source, and the glass-only override was removed.

---

## 2026-09-30 — Task-due ticks removed from the day arc

**Problem / trigger** — The arc's legend had a fourth entry, "task due",
with small dots on the timeline for Todoist tasks with a due time. Tasks
aren't calendar events — the user doesn't put them on their calendar — so
a calendar color and marker for them read as noise.

**Decision** — Removed the legend entry and the dots (and the now-unused
`buildArcTasks` / `tasks` prop). Tasks live only in the Today's tasks card.
The ticks row stays as an empty spacer, since the NOW pin reaches into it.

**Reasoning** — The arc should mirror the calendar the user actually
keeps; a second kind of mark with its own color diluted the color language
the recent glass/pastel work was sharpening.

**Alternatives considered** — Keeping the dots but dropping the legend
(unexplained marks); showing due-tasks as outlined pseudo-events (more
calendar-like, but still implies they're scheduled when they aren't).

**Tradeoffs / open questions** — This diverges from the reference design,
which had the ticks. If time-specific tasks start mattering on the
timeline, they could come back as an opt-in setting.

---

## 2026-09-30 — Scrolling day arc with bigger bubbles, on by default (trial)

**Problem / trigger** — Even with "Expand" available, the default arc
squeezed a packed day into the card's width, so most blocks carried only a
clipped name. The ask: make the bubbles bigger when needed and let the
calendar scroll sideways, so each one can say more.

**Decision** — Expanded is now the default (an explicit "Fit day" is
remembered). The zoom sizes the day so its shortest event gets ~150px,
capped at 280px/hour, and **never less than the card's own width**: a
day that already fits doesn't scroll at all. Lone bubbles grow to 100px
tall and show the name (2 lines), the time *range*, and a location / call /
attendee line. Scrolling gets a soft fade on whichever edge has more day
beyond it, plus click-and-drag panning for mouse users (a mouse wheel can't
scroll sideways; trackpads and touch already can). A drag never opens an
event; a click still does.

**Reasoning** — "Bigger if needed" maps directly to max(needed, fits): the
scroll only appears when the day is dense enough to deserve it. The fades
answer "is there more?" without extra UI chrome. Drag-to-pan beats hijacking
the vertical wheel, which would trap page scrolling whenever the pointer
crosses the arc.

**Alternatives considered** — Converting vertical wheel to horizontal
scroll (traps page scroll); ‹ › arrow buttons (more chrome, slower than a
drag); making the whole card taller instead of wider (doesn't fix the
horizontal squeeze that causes clipping).

**Tradeoffs / open questions** — A dense day becomes several card-widths
long (today: 4480px), so you see a window of the day, not all of it.
"Fit day" is the escape hatch; whether expanded stays the default is the
point of this trial. *Update, same day:* after using it, 4480px felt like
too much scrolling — dialed back to ~120px per shortest event and a
200px/hour cap (today: 3200px, about 30% shorter); bubbles still carry
name, range and location. Overlap strips still show one line (name + range);
the front strip has spare height that could carry the location too.

---

## 2026-09-30 — Short events on the day arc: always name them inside, and an "Expand" zoom

**Problem / trigger** — The day arc is a single horizontal strip scaled to
fit the card, so a 15–30 minute event is a sliver. Three rounds of fixes
chased where its name should go: first below the band (read as broken,
collided with neighbours), then inside-or-beside with a hard cut-off (a
block under 44px still showed nothing inside). The feedback each time was
the same: the block itself should say *something*, and it'd be nice to see
the day "expanded" when it's crowded.

**Decision** — Two parts. (1) A block always shows at least the start of
its name inside, chosen by its real pixel width (CSS container queries, not
% of the day): wrapped text when there's room; under 44px, the name written
*vertically* in a lone block (tall and thin) or a single faded line in an
overlap strip (short and thin); blank only under ~14px. Overlap strips drop
the time entirely rather than clip it to "1:0". (2) An "Expand" toggle in
the arc header zooms the timeline so the day's *shortest* event gets ~96px
(clamped 90–200px/hour), makes the band taller for roomier overlap strips,
scrolls sideways, and opens on "now". Remembered per browser.

**Reasoning** — Every earlier attempt moved the name *away* from the block,
which breaks the one-glance mapping between a block and its label. Vertical
text uses the dimension a thin block actually has. For the zoom, sizing to
the shortest event makes it adaptive: a sparse day barely zooms, a packed
one zooms more — no zoom slider to fiddle with. Opening on "now" matches
why you look at a morning dashboard.

**Alternatives considered** — Initials ("ETM") in tiny blocks: compact but
unrecognizable next to the real names. A zoom slider or +/- buttons: more
control than a glanceable dashboard needs. Auto-trimming the day to
first-to-last event ("fit to events"): helps, but changes the scale under
you as the day's events change; could still be a later option. A vertical
Google-style day view: a different layout entirely, not the design's arc.

**Tradeoffs / open questions** — Vertical text is slower to read than
horizontal; it's a fallback, and the tooltip / popover / agenda carry the
full name. Expanded mode means the whole day is no longer visible at once —
hence a one-click toggle back ("Fit day") rather than making it the
default. The expand preference is per browser (localStorage), not in the ⚙
settings cookie, since it's a viewing convenience rather than a setting.

---

## 2026-09-28 — A PR that GitHub called "merged" but wasn't, and why

**Problem / trigger** — Asked to change the day-arc window to 8am–midnight,
the answer should have been "open the ⚙ panel, type 8 and 24" — that
feature had already been built and merged as PR #16. Instead, the live
dashboard still showed the old 6am–10pm default, and `settings.ts` on
`main` had no `dayStart` field at all. `gh pr view 16` reported
`state: MERGED`. The code told a different story.

**What actually happened** — PR #16 had been built stacked on PR #15's
branch, then split off cleanly with `git revert` once I noticed the
mis-scoping (logged at the time). That revert was the right call for #15,
but it meant #16's branch and #15's branch shared a git ancestor commit
that later got *undone* on #15's side. When #16 was merged sometime after
#15 and #17 had already landed, git's own duplicate-change detection
(triggered by that shared, since-reverted ancestor) treated #16's entire
commit as a no-op and merged an empty diff — no conflict, no error, just
silently nothing. `gh`/GitHub still recorded a merge event and a "MERGED"
state, because from GitHub's side, a merge genuinely happened — it just
didn't change any files.

**Decision** — Don't try to rebase or cherry-pick out of that history
(confirmed firsthand: rebasing the old branch onto current `main`
reproduced the exact same empty-merge behavior, for the same reason).
Rebuilt the feature as fresh edits against current `main` instead, verified
line-by-line against what the original PR was supposed to contain, and
shipped it as a new PR rather than trying to reconcile the broken one.

**Reasoning** — Once git's history contains a commit and its own exact
revert, that commit is permanently "cheap" to silently no-op in any future
rebase/merge that can see both — fighting that is more fragile than just
re-authoring the (small, well-understood) diff cleanly. A "merged" PR
state is a claim about what GitHub *did*, not a guarantee about what
changed — worth verifying by grepping for the actual expected code, not
just trusting API/UI status, especially for anything that was built by
stacking one branch on another mid-session.

**Tradeoffs / open questions** — This class of bug is specific to the
stack-then-split-via-revert pattern used earlier that same day. Since PRs
here are usually short-lived and merged quickly, the safer default going
forward is to avoid the mistake in the first place (double-check `git
status`/`git branch --show-current` before every commit) rather than
relying on revert-based cleanup once multiple stacked branches exist.

---

## 2026-09-27 — Configurable day/weather window, and decoupling the two

**Problem / trigger** — The day arc's 6am–10pm span and the weather card's
hourly range were the same fixed number, both baked into env config. The
tracked day actually starts around 8am and ends around midnight; separately,
showing weather from 6am is noise — nobody's checking the forecast before
they're up.

**Decision** — `dayStart` / `dayEnd` / `weatherStart` join the existing
settings model (URL query → cookie → this deployment's `DASHBOARD_ARC_FROM`/
`ARC_TO` → a hardcoded fallback), editable from the same ⚙ panel. Weather
gets its *own* start, independent of the arc's, but always shares the arc's
end — there was no complaint about weather cutting off too early, only
starting too early.

**Reasoning** — Folding these into the *existing* settings/cookie system,
rather than inventing a new mechanism, was close to free: the precedence
chain, the persistence, and the panel were all already built for
theme/density/time. The harder call was *not* reusing the day arc's window
for weather too, even though they'd always been the same number — once
you're asking "when does my day start," "when do I want to see the
forecast start" is a related but different question.

**Alternatives considered** — A single shared "day window" with weather
just inheriting it (the status quo, just made configurable) — rejected
because it doesn't fit the request: an 8am–midnight day with a 6am weather
start needs two numbers, not one made editable.

**Tradeoffs / open questions** — `dayEnd` support stops at `24` (midnight,
the same calendar day) rather than allowing a day that runs into the next
calendar day — the latter needs actual date-rollover handling for
agenda/task times, which nothing asked for yet. Caught and fixed a real
latent bug along the way: `formatHour` collided hour `24` with noon, both
reading "12:00pm" — never triggered before because `arcTo` had never been
anything but a mid-window value like `22`.

---

## 2026-09-27 — Editing calendar events: scope, single-occurrence semantics, and what's out

**Problem / trigger** — The agenda/day-arc's event popover was read-only.
Mirroring the just-shipped Gmail actions, the ask was to delete and
reschedule events from the dashboard directly, plus edit "as seen in
Google Calendar" where reasonable.

**Decision** — Widened the Google scope to `calendar.readonly` +
`calendar.events` (not the broader `calendar` scope, which also grants
creating/deleting/sharing whole calendars — a much bigger blast radius than
"edit events"). The event popover became a real editor: rename, reschedule
(date + start/end time), location, description, and delete with a confirm
step. Deliberately **not** editable here: guests, reminders/notifications,
and recurrence — `event.htmlLink` ("Open in Calendar") is the escape hatch
for anything not covered.

**Reasoning** — Delete/reschedule were the explicit ask; guests and
recurrence editing are a different order of complexity (recurrence
specifically needs a "this event / this and following / all events"
chooser, which Google Calendar itself surfaces as a whole separate dialog)
for something that wasn't the actual request. Building those without being
asked would have been speculative scope, not responsiveness.

**A real bug this caught before it shipped** — Event ids were built from
`{calendarIndex}:{eventId}`, where the index was just the array position
from that render's `discoverCalendarIds()` call. Once auto-discovery
replaced an explicit calendar list, that order was never guaranteed stable
between requests — an edit or delete could silently target the *wrong
calendar's* event if discovery happened to return a different order
between the read that produced the id and the write that used it. Fixed by
encoding the real calendar id in the composite id instead of a position.
Caught during implementation, before any write functionality existed to
expose it — a good example of a change (multi-calendar merge) quietly
setting up a bug in a *different*, later feature (editing) that hadn't
been built yet when the first change shipped.

**Alternatives considered** — The full `calendar` scope (simpler — one
scope instead of two) — rejected on the same least-privilege reasoning as
`gmail.modify` vs. `mail.google.com`: grant exactly the capability being
built, not the most convenient scope that happens to include it.

**Tradeoffs / open questions** — Deleting or rescheduling a recurring
event's instance from here always acts on that single occurrence — there's
no way from this card to edit "all future instances," matching Google
Calendar's own default behavior but not its full flexibility. If that gap
turns out to matter in practice, it's the natural next scope to add.

**Found in live testing, not fixable in this app** — Writes fail with a
bare `403 Forbidden` against the account used to test this (a Google
Workspace / school-managed address), even though: the token is freshly
minted with the correct scope, and the account is confirmed the organizer
of every event tested. Reads and Gmail's `gmail.modify` writes work fine
on the same account. That combination — correct auth, correct ownership,
still blocked, and only for one specific API — is the signature of a
Workspace admin's API access-control policy restricting third-party apps
from writing to Calendar specifically, not a bug in this app's OAuth flow
or request shape. Nothing to fix here; the error message was rewritten to
say so plainly instead of surfacing a bare status code, since a personal
(non-managed) Google account should hit no such wall.

---

## 2026-09-27 — Making Trash/Move feel instant, after real use surfaced the lag

**Problem / trigger** — Using the just-shipped Trash/Move actions for real,
two things felt slow: the label picker had a visible loading beat every
time "Move…" was clicked, and clicking Trash or a label left the row
sitting there for a moment before it actually vanished. Neither was a
one-off — they were structural, in how the previous pass built the feature.

**Decision** — Two separate fixes for two separate causes:
1. Fetch `/api/replies/meta` once, on the card mounting, into a
   module-level cache — not lazily inside the popover the first time it
   opens. By the time anyone can click "Move…", the labels are already in
   memory; the popover has nothing left to wait on.
2. Stop rendering a cleared reply the moment its action *succeeds*,
   rather than waiting for the `router.refresh()` that follows to
   reconcile server state. That refresh re-fetches the whole page's data —
   weather, tasks, calendar, everything — not just this one row, so tying
   the row's disappearance to it meant a visibly slow remove for a change
   that's conceptually just "hide this one thing."

**Reasoning** — Both are the same underlying lesson: *don't make the
user's perceived latency equal to a slower system's actual latency* when
the two aren't really coupled. The label list doesn't need to be fetched
per-interaction — it changes rarely, so loading it once, early, and
reusing it removes the wait entirely instead of just hiding it better. The
cleared row doesn't need to wait on the *entire* page's server round-trip
to know it should disappear — the outcome of one write is enough
information on its own.

**Alternatives considered** — For the row removal, keeping the optimistic
*dim* (the original `.reply--cleared { opacity: 0.4 }`) instead of an
outright hide, so a failed request had a visibly "in-flight" row to revert.
Replaced instead with: hide immediately, and on failure, un-hide it and
surface an inline error — the success path (the overwhelmingly common one)
gets full-speed feedback, and failure still recovers cleanly, just via a
different visual state instead of a lingering dim.

**Tradeoffs / open questions** — The label cache is seeded once per page
load and never invalidated — a label renamed or deleted in Gmail directly
won't show up here until the next full reload. Acceptable for how rarely
labels change relative to how often the card refreshes; worth revisiting
if that assumption stops holding.

---

## 2026-09-27 — Trash / move-to-label on "Needs a reply" (and a hover-visibility miss)

**Problem / trigger** — The inbox card was read-only: seeing a message that
didn't need attention meant switching to Gmail to actually clear it. A
curated list that can't be acted on just becomes a second copy of the inbox
to keep mentally dismissing.

**Decision** — Two actions per message: **Trash** (with an arm/confirm
step, same pattern as task deletion) and **Move…** (a small popover listing
existing Gmail labels as one-click chips, plus free text to create a new
one). Both use `gmail.modify` — read, label, and trash, but never a
permanent, bypass-the-trash delete — rather than the much broader
`https://mail.google.com/` scope real permanent deletion would need.

**Reasoning** — In Gmail's own model there's no real distinction between
"delete" and "archive to a folder" the way older mail clients drew it —
Trash *is* a label, same as any other. Building both actions on the same
`modify` scope, as label add/remove calls, kept the permission footprint to
exactly what "get it out of the inbox view" requires, with Gmail's own
30-day Trash window standing in for undo rather than building one.

**Shipped-then-caught mistake** — The first pass hid both action buttons
behind `opacity: 0`, revealed only on hover (mirroring `.task__body`'s
hover-tint elsewhere in the app). Once actually reconnected and tested with
real mail, *I* couldn't find my own buttons — not a screen-reader or
keyboard-nav gap, just: nothing on screen hinted they existed at all. Fixed
by making them permanently visible, small pill buttons at rest. Worth
stating plainly: hover-reveal is fine for a secondary affordance next to an
already-visible primary one (a task's rename-on-click, an event's
click-to-expand); it's the wrong call for the *only* way to reach a
feature, since at that point "hover to discover" isn't discovery.

**Alternatives considered** — A confirm-free single-click trash with an
"Undo" toast — closer to some mail clients' muscle-memory, but would have
meant building real undo state rather than relying on Gmail's own Trash,
for a feature that's already one extra click away from irreversible.

**Tradeoffs / open questions** — The row now has two more small buttons
sitting in front of the note chip at all times — measurably busier than the
static reference's reply row, in exchange for the card actually being able
to do what its title promises.

---

## 2026-09-27 — Merge multiple shared calendars into one agenda (revised same day: curated list → auto-discover + opt-out)

**Problem / trigger** — The agenda only ever showed one calendar (the
account's own "primary"), even though other calendars — including ones
belonging to entirely different Google accounts — had been shared with it.
A shared-with-you calendar is real signal for "what does my day look like,"
and the card was silently dropping it.

**First decision (shipped, then reconsidered)** — An explicit,
comma-separated list of calendar addresses/ids to merge (opt-*in*),
reasoning that a curated agenda shouldn't inherit noise (declined events,
subscribed holiday calendars) just because it's technically visible via
`calendarList`, and that an explicit list keeps the agenda's contents 1:1
with a value you can read in `.env`, not indirectly tied to whatever
Google's own sidebar happens to have checked.

**Why it was reconsidered** — In practice, opt-in was cumbersome: every
newly-shared calendar needed a manual env-var edit before it would ever
show up, which is exactly backwards from how sharing normally works — you
find out a calendar exists *because* someone shared it, not because you
went looking for its address to add to a list. The friction I'd flagged as
a hypothetical "if this turns out to matter" tradeoff turned out to matter
immediately.

**Final decision** — Auto-discover via `calendarList` (every calendar the
account can see, down to `freeBusyReader` access) and merge all of them by
default, with an opt-*out* list (`GOOGLE_CALENDAR_EXCLUDE_IDS`) for
anything genuinely unwanted. This flips the default from "nothing extra
unless named" to "everything unless excluded" — matching how the person
actually experiences calendar sharing (additive, from Google's side) rather
than how the config file experiences it (additive, from a list you maintain).
Per-calendar fetch failures still don't blank the others (`Promise.allSettled`),
and event ids still get a per-calendar-index prefix, since Google's ids are
only unique within their own calendar.

**Alternatives considered** — Filtering auto-discovery to only calendars
marked `selected` in the user's own Google Calendar UI, as a proxy for "I
already said I want to see this." Not used: it silently depends on a Google
Calendar UI setting neither this app nor its config file ever shows the
value of, whereas an explicit exclude-list is visible and legible in
`.env` even though the include set (mostly) isn't.

**Tradeoffs / open questions** — The failure mode flips too: opt-in risked
missing calendars you'd want; opt-out risks *over-including* — a stray
subscribed calendar, a low-detail free/busy share — until you notice and
exclude it. Untimed (all-day) events are already filtered out upstream
(the existing `start.dateTime` check), which happens to keep most
holiday/birthday-style calendars from cluttering the timed agenda without
any special-casing for this feature.

---

## 2026-09-27 — Lock down the private deployment by default

**Problem / trigger** — After splitting the app into a private (live-data)
and public (demo) deployment, a live check showed the private deployment's
production URL was fully public — no login wall — serving real task and
calendar content to anyone with the link. `vercel project add` (creating a
project via CLI rather than importing through the dashboard) defaults its
deployment-protection scope to exclude the production alias, on the
assumption that a "production domain" is meant to be public. That's backwards
for a personal-data app, where production is the *one* deployment that must
not be public.

**Decision** — Turn on Vercel Authentication (SSO protection) scoped to
*all* deployment types, including the production alias, via a direct API
call once the CLI's own toggle proved insufficient (see below). Verified
empirically with `curl` against the actual URL, not just by trusting the
dashboard's reported state.

**Reasoning** — Free (password protection needs a paid plan we're not on),
and it fully closes the specific gap that mattered: the plain URL an
unauthenticated visitor would load. "It's probably fine" wasn't good enough
once real inbox/calendar content was on the line — the fix wasn't done until
an unauthenticated `curl` actually got redirected to Vercel's auth page.

**Alternatives considered** — Password protection (rejected: paid-plan
only). Leaving it on the CLI's default scope (`prod_deployment_urls_and_all_previews`,
which exempts the production alias) — rejected once testing showed it left
exactly the URL in question open.

**Tradeoffs / open questions** — Only I can view the private deployment now
(requires a Vercel login), which is the intended tradeoff. Worth re-checking
this setting any time the project is recreated or transferred, since it's a
default that fails open, not closed.

---

## 2026-09-26/27 — Split into a private (live) and public (demo) deployment

**Problem / trigger** — Wanted a version of the dashboard to point people at
(e.g. in a portfolio) without exposing personal task/calendar/email content,
while still having one codebase and one source of truth — a change made once
should reach both without a separate "publish to demo" step.

**Decision** — Same GitHub repo and branch, two separate Vercel projects with
different environment variables. The private one gets every real
integration secret; the public one gets none. Both auto-deploy from `main`.

**Reasoning** — The app already had the right shape for this: every
`/api/tasks*` write route checks `features.todoist`/`features.google` before
calling out, so a deployment with zero secrets fails closed (clean 400s,
never a real API call) rather than erroring in a way that could leak intent
or retry into a real account. Combined with the existing `isDemoMode` /
`DASHBOARD_FORCE_MOCK` fallback to the frozen reference dataset, "public
demo" turned out to require no new product logic at all — just a second
deployment with an empty environment. That's a strong argument, in
hindsight, for designing the mock-data fallback as a first-class path from
day one rather than an afterthought: it's what made the demo deployment
nearly free.

**Alternatives considered** — One deployment, two domains, with middleware
switching to demo mode by hostname. Rejected: it would mean the real secrets
live in the same running process that serves the public domain — a single
missed check away from leaking. Two deployments make the safe case the
*only* case for the public one: it has no secrets to leak, structurally.

**Tradeoffs / open questions** — Two projects to keep in sync on
non-secret settings (Node version, framework preset, etc.) — a small
maintenance surface traded for a much simpler security story.

---

## 2026-09-06 — "Sample" marker for stale-but-configured data sources

**Problem / trigger** — `dashboard-data.ts` already tracked, per card,
whether a slice's live fetch had failed and fallen back to mock data — but
nothing surfaced that to the viewer. A silently-stale Calendar/Gmail card is
indistinguishable from "nothing's on your calendar today," which is a
trust problem: the one thing this dashboard promises is that what's on
screen is real.

**Decision** — Extend the live/mock status to three states — `live`,
`mock` (configured, but the fetch is currently failing), `off` (nothing
configured for this slice) — and show a small "Sample" tag only in the
`mock` case. `off` stays silent, so demo mode (everything `off`) shows no
alarming tags at all.

**Reasoning** — The distinction that actually matters to a viewer isn't
"is this real," it's "did you mean for this to be real." An unconfigured
integration showing sample data is expected and fine; a configured
integration silently failing is the case worth flagging. Collapsing those
into one boolean (the original `live | mock`) couldn't make that
distinction.

**Alternatives considered** — A single global banner ("some data may be
stale") — rejected as less useful than per-card attribution, since a viewer
would still have no idea *which* card to distrust.

**Tradeoffs / open questions** — This shipped without ever being exercised
end-to-end in review — it happened to catch a real, pre-existing Google
OAuth failure (`invalid_grant`) the very first time the app ran after this
change landed, which was a nice unplanned validation of the design.

---

## 2026-09-06 — In-app settings panel, with URL query still taking precedence

**Problem / trigger** — Appearance/Density/Time were URL-query-only
(`?theme=dark&density=focused`) — functional, but there was no way to set a
preference from inside the app itself, and nothing persisted between visits.

**Decision** — A ⚙ trigger in the footer opens a small popover with three
segmented controls. Picking an option writes a `dashboard_prefs` cookie and
refreshes the server render. Precedence became URL query → cookie →
defaults, in that order — not cookie → URL, and not cookie only.

**Reasoning** — The URL-query behavior was worth keeping, not replacing:
being able to link the dashboard in a specific state (dark mode, for a
screenshot; 24-hour, for a specific audience) is a real, existing use case.
Making the cookie *win* over an explicit query param would have silently
broken every link anyone had already shared. Layering the cookie in as the
new *default* — below an explicit query param, above the hardcoded
defaults — added persistence without taking anything away.

**Alternatives considered** — A `localStorage`-based preference (client-only,
no cookie) — rejected because settings need to be known during server
rendering (the greeting, time formatting, and density filtering all happen
server-side), and `localStorage` isn't available there.

**Tradeoffs / open questions** — None outstanding; this is the kind of
precedence decision that's easy to get backwards without noticing for a
while, so it's worth a code comment as well as this entry.

---

## 2026-09-06 — Fixed: invisible text in system dark mode

**Problem / trigger** — A prior change made the dashboard follow the OS's
light/dark preference by default. Once live, the "shape of the day" note
(and a few other elements) rendered *legible-in-light, invisible-in-dark* —
near-black green text on a dark-green tint, well under 2:1 contrast.

**Decision** — Traced it to a mismatch between the component and the CSS's
own stated contract: the CSS's dark-mode overrides were written to apply
only when the theme element carried *no* `data-theme` attribute at all
(meaning "system"), but the component was unconditionally setting
`data-theme="system"` literally — so the selector never matched. Fixed by
omitting the attribute for the "system" case, matching what the CSS already
assumed.

**Reasoning** — The CSS file already documented its own contract in a
comment ("system... leaves it off"); the bug was the component not honoring
a rule that had already been written down. The safer fix was making the
component match the documented contract, rather than changing the CSS to
match the component's (arguably accidental) behavior — the CSS's approach
generalizes to more cases (any future "system"-like state) with less
special-casing.

**Alternatives considered** — Rewriting the CSS selectors to match on
`[data-theme="system"]` explicitly — would have worked, but every other
consumer of "no explicit theme" (there are several, including a portalled
popover component) would have needed the same explicit case added, whereas
fixing the two places that *set* the attribute was one change in two spots
versus N changes in the CSS.

**Tradeoffs / open questions** — A reminder that a design system's own
documented contract is worth grep-ing for before assuming a visual bug is a
missing style, rather than a broken assumption.
