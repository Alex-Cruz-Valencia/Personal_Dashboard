# Backlog

What this product could do next, why, and in what order. `DESIGN_LOG.md` records decisions already
made; this file records the ones still open, so the reasoning behind each priority isn't lost.

**The product goal:** one page that tells me what needs me today and lets me deal with it there.
Its one user is me, so "evidence" below means something I saw in daily use, not a survey.

**How items are ranked:** impact on that goal against effort, reuse of what exists breaking ties.
Impact asks how often the problem comes up and what it costs when it does. Effort is relative: S is
an afternoon, M a few days, L a week or more.

**Status:** `Now` (being built), `Next` (ordered, not started), `Later` (worth doing, not yet),
`Done` (shipped, moved to the bottom with its PR), `Dropped` (decided against, with why).

## Now

Nothing in progress.

## Next

Nothing ordered. Pick from Later.

## Later

### B-24. Focus cycle: after the first week
The first version (DESIGN_LOG "Focus cycle") is local to one browser and the "waiting on" list is typed by hand.
- **Switch the default to 45 / 5 / 10** once focus holds: the check-in suggests it after a steady week, and a Todoist
  reminder is set for 2027-01-07. Judge by the tally: few "Check now" early ends, check-ins ending on time.
- **Live phase on every device** (iPad beside the laptop): the cycle's timestamps through shared state. About half a day.
- **Agent status in the check-in:** Claude Code hooks post labels and statuses (never content) to a guarded endpoint,
  so "waiting on" fills itself. About a day, with the route's guards.
- **Sound on/off** in ⚙, if the chime turns out to be a problem in shared spaces.
- **Impact / effort:** High if the week goes well / S–M each.

### B-22. Sync the Health journal across devices
Check-ins, water, targets and workout plans (`dashboard_health_v1`) are still browser-only, while settings and hidden
rows now sync (DESIGN_LOG 2026-12-17). Deferred because the Health page is being reworked on its own branch, and the
journal is the user's own health data: it needs its own store, a merge rule per dated day, and an explicit decision to
put it on the server. Also: the MCP's `get_messages` doesn't yet leave out rows hidden in shared state.

### B-21. An above-the-fold check for the first screen
- **What:** a browser test (Playwright or similar) that loads My day at a laptop size and a phone size and asserts the
  calendar and the first task rows sit above the fold, so a new prompt can't push them off again (round 2, R56).
- **Why not yet:** the repo has no browser test runner; the prompt slot (DESIGN_LOG, "One prompt slot") fixes today's
  pile-up, and adding a framework for one test was left for its own change. It also needs fixed data to measure.
- **Impact / effort:** Medium / M

### B-23. Clarify: after the title fixes
The 2026-12-23 research round's list. Done the same day (DESIGN_LOG "Clarify reads the whole email"): full
work/school messages for the AI and the card, quoted history and signatures cut first, the email's key sentence in
the task's description, selecting email text for the title (or as another task), an honest count, and local answers to project and date
questions.

**On hold (2026-12-23):** the owner is using Clarify as it is. If it starts to feel like the wrong shape, try the lab
shapes then. Left for that day:
- **Trim the chrome:** one header row, the fate in the button label, Why on demand, a 44px phone layout with the item
  above the list. Waits on the shape, since each shape changes the chrome differently.
- **Pick a shape from the lab:** `/lab/clarify` has "everything is the editor", list mode and in place on the same
  sample queue, with a click/key/time tally. Run each once, then build the winner into the real Clarify.
- **Impact / effort:** High / M for the shape; S for the rest. Revisit only on the owner's word.

### B-20. Clarify: what the Saturday session left
- **Open decisions:** drafts and trash on work/school mail (the hard no-send rule keeps Composio drafts out;
  those inboxes archive only), whether the to-do label has the same name in every inbox, and whether
  Clarify needs its own AI hourly allowance.
- **Impact / effort:** Low / S each

### B-18. Weekly review: the rest of the GTD pass
The thin weekly review (DESIGN_LOG 2026-12-16) has Done, Slipped, Week ahead and Inbox. Left out on purpose until
it proves it gets used: deferral counts on Slipped (`lib/deferrals.ts` now exists; `Task.deferrals` isn't shown there yet), Waiting on threads,
undated tasks and Someday items older than 30 days, projects with no dated next action, and 1–3 weekly
objectives shown above the week strip. Effort M. Rank: after a few weeks of real use show whether the pass is run.

### B-17. Later: the rest of the presets, and a Snoozed view
- **Problem:** Later (2026-12-16) covers fixed times. The research sweep (C28) also proposed "After my
  next meeting", "Before my next meeting with this sender", a "Snoozed (n)" list of everything put off,
  and an "Also archive the email?" offer when a task made from one is completed.
- **Why later:** the meeting presets need calendar matching against senders; the list and the
  completion offer are nice to have once the basic snooze has been lived with.
- **Effort:** M.

### B-16. Settings → Connections: what phase 1 left
- **Problem:** Hevy, FatSecret and Notion have no per-browser switch (they aren't read through
  `dashboard-data`'s `use` map); "last read" lives in one server's memory, so a fresh Vercel instance says
  "not read here yet".
- **Idea:** route Health and Clarify reads through the same off list; keep the last-read records in Redis
  like the MCP last call.
- **Impact / effort:** Low to medium / S each

### B-6. Meeting prep
- **Problem:** finding the context for the next meeting means searching mail and docs by hand.
- **Idea:** before a meeting, show recent emails with the guests, linked docs and related tasks.
- **Open question:** this sends more to the model, against the "send the minimum" rule. It may work
  with plain search and no AI.
- **Impact / effort:** Medium to high on busy days / L
- **Status:** partly shipped 2026-12-16 (#166) with plain search and no AI (event card "Prep": recent threads with
  the guests, possibly related tasks, a Gmail search link). Still open: linked docs (the event's Drive
  attachments) and a prep line in the Now/Next readout before a meeting.

### B-10. Small gaps left from the bug hunt
- Clarify's event form can't end an event at midnight.
- The task menu inside forms doesn't manage keyboard focus when its view changes.
- Stray-click protection doesn't cover the task form in the reply queue.
- A saved reply draft can't be edited from the dashboard, only in Gmail.
- **Impact / effort:** Low / S

### B-11. Try the undo and Gmail link paths on real data
- **Problem:** undo for real Gmail and Calendar writes, and Gmail links with several accounts signed
  in, have only been tested with intercepted requests or unit tests.
- **Done when:** each has been used once on something unimportant.
- **Impact / effort:** High if broken / S

### B-9. Better undo reach
- **Problem:** undo covers the latest action only, and edits made in an open editor aren't covered.
- **Why later:** wait to see whether that's ever missed in daily use.
- **Impact / effort:** Low / M

### B-12. Plan the day: what's left
- **AI plan:** "Plan with AI" proposes blocks across free gaps. `/api/plan/suggest` still exists. Wait
  to see whether dragging feels like too much work.
- **Phone:** dragging needs a mouse. A "Block next free time" menu item would cover touch and keyboard.
- **Tomorrow:** plan onto tomorrow from the night review.
- **Impact / effort:** Medium / M

### B-13. Push notifications
- **Problem:** event alerts only work with a dashboard tab open.
- **Idea:** a service worker, saved device subscriptions and a scheduled server check. iPhone needs
  the dashboard on the Home Screen, and Vercel's schedule may be too coarse for a 10-minute alert.
- **Why later:** see first whether missed alerts actually happen.
- **Impact / effort:** Medium / L

### B-14. "Leave by" for tomorrow's first event
- **Problem:** Tomorrow at a glance says when the first event starts, not when to leave for it.
- **Idea:** travel time from a maps API for events with a place, shown on the "First" line.
- **Why later:** a new key and data source; see whether the start time is enough.
- **Impact / effort:** Medium / M

## Decided against for now

- **Finances as a data source.** More to look at, when the real problem is deciding what to do with
  what's already here. (Slack was on this line too; it came in through Composio with Messages, #98,
  because work conversations there were the thing being missed.)

Health now has a separate `/health` page (2026-11-07), with real Hevy training
history and browser-local check-ins. The choice of nutrition, sleep and
activity sources remains future work.

## Done

| ID | Item | PR | Date |
| --- | --- | --- | --- |
| — | Safe to adopt: no owner name in the MCP, CI on every PR, CHANGELOG, version in Settings, SECURITY.md, issue forms | #174 | 2026-12-16 |
| B-19 | Docker release workflow (`release-image.yml`); `v0.1.0` published to GHCR, pullable without sign-in | #169 | 2026-12-16 |
| — | Docker image and Compose; Deploy button sets up Redis (release workflow came in #169) | #168 | 2026-12-16 |
| — | Connect Google only behind a sign-in; optional built-in login | #167 | 2026-12-16 |
| B-6 (part) | Meeting prep without AI; back-to-back runs; deadlines at risk | #166 | 2026-12-16 |
| — | Get started fastest first; read-only calendar link (`ICAL_URLS`) | #165 | 2026-12-16 |
| — | Keyboard-first review and Messages, `?` shortcuts list, Put on calendar… | #164 | 2026-12-16 |
| — | Since you last looked; Ambient glance line | #163 | 2026-12-16 |
| — | Export/import settings; MCP access log and read-only token | #162 | 2026-12-16 |
| — | Ready-to-resume note; "N done today" | #161 | 2026-12-16 |
| — | AI summaries screened; drafts with placeholders held back | #160 | 2026-12-16 |
| — | Moved 3×, tomorrow's load, day closed | #159 | 2026-12-16 |
| — | Today's one thing (Highlight) and an explained Next up | #158 | 2026-12-16 |
| — | Messages: Later presets (synced), Add task and archive, no one-click AI archive for people | #157 | 2026-12-16 |
| — | Google sign-in expiry warning, exact sign-in fixes, Test per connection | #156 | 2026-12-16 |
| — | Weekly review (thin; rest is B-18) | #155 | 2026-12-16 |
| — | Last good data "as of"; refresh hold | #154 | 2026-12-16 |
| — | Overdue group with Reschedule all; tab title glance | #153 | 2026-12-16 |
| — | Join from the readout; unanswered invites hold no time | #152 | 2026-12-16 |
| — | Quick Add (Q) | #151 | 2026-12-16 |
| — | Theme default follows the device | #150 | 2026-12-16 |
| — | Quick bugs from the research sweep | #149 | 2026-12-16 |
| — | Going public: MIT license, honest setup stages, setup guide, privacy page, owner defaults | #145–#148 | 2026-12-16 |
| — | iPad layouts; Messages "All clear" | #142–#144 | 2026-12-15 |
| — | Icon rail archived; footer ⚙ leads to the pages | #141 | 2026-12-16 |
| — | Widgets layout (prototype) | #140 | 2026-12-15 |
| — | Todoist-style task composer | #139 | 2026-12-16 |
| B-15 (learning) | The AI learns from corrections; email archived, never deleted | #138 | 2026-12-11 |
| — | Settings page, keys in Settings, confirm dialog, ⌘K (Settings phases 1–5) | #131, #134–#137 | 2026-12-11 |
| — | Messages shows the whole inbox (unfiltered), Promotions/Social left out, last 14 days | #127, #128, #132 | 2026-12-11 |
| — | Privacy mode | #126 | 2026-12-10 |
| — | Adjustable calendar / tasks split | #125 | 2026-12-10 |
| — | Claude makes the AI suggestions through the MCP; the `LLM_*` model is the backup; task style | #121, #122, #124 | 2026-12-10 |
| — | Clarify leads with the suggestion | #123 | 2026-12-10 |
| — | Clarify: readable email text, AI failures say so | #120 | 2026-12-10 |
| — | Card opacity, "That's the day" all or nothing, date shown once | #116–#119 | 2026-12-09 |
| B-15 | Finish Clarify for the Saturday session (phases 1–7; leftovers in B-20) | #104, #105, #108–#113 | 2026-12-09 |
| — | Messages: a row opens to the whole message | #114, #115 | 2026-12-08 |
| — | Connections window; Claude chat MCP sign-in | #106, #107 | 2026-12-07 |
| — | Dashboard MCP for Claude | #103 | 2026-12-05 |
| — | Messages across Slack, work and school via Composio; summaries; logos; archive whole threads | #98–#102 | 2026-12-04 |
| — | Never fail silently; no cached Todoist lists | #96, #97 | 2026-11-28 |
| — | Background email triage with follow-ups | #95 | 2026-12-03 |
| — | Health page with Hevy and FatSecret | #87, #91–#93 | 2026-11-08 |
| — | Shared "It's fine", one-click Reference files, no Focus 25, now line snaps | #88–#90, #94 | 2026-11-08 |
| B-5 | Waiting on others | #86 | 2026-11-07 |
| — | Tomorrow at a glance in the evening card | #85 | 2026-11-06 |
| — | Event alerts, while a tab is open | #82 | 2026-11-01 |
| — | Sky themes | #82 | 2026-11-01 |
| B-3 | Plan the day: drag a task onto the calendar | #81 | 2026-11-01 |
| B-4, B-7 | Day review: Overdue reset and End-of-day shutdown as one feature | #80 | 2026-11-01 |
| B-8 | Suspected bugs checked: 7 fixed, 3 closed (below) | #79 | 2026-11-01 |
| B-1 | Undo after writes | #78 | 2026-11-01 |
| B-2 | Finish the bug hunt, add a test suite | #78 | 2026-11-01 |
| — | Needs attention as one line of counts | #77 | 2026-11-01 |
| — | Top three bug hunt fixes | #76 | 2026-11-01 |

### What B-8 found

Correctness work: each suspicion was tested on real data before anything changed.

| Suspicion | Result | Evidence |
| --- | --- | --- |
| DNS rebinding past the write guard | Fixed | A forged host got through the guard (400, not 403). Now 403 on every route |
| Clarify draft addressed to yourself | Fixed | No live case today, but the logic allows it. Now continues to the original recipient |
| Non-ASCII names in a draft's `To:` | Fixed | Sent unencoded. Now encodes the name only; unit tested, no real draft saved |
| Gmail links fixed to `/u/0` | Fixed | Now name the connected account. Not tried with several accounts signed in |
| HTML email loses links and entities | Fixed | Unit tested |
| Parallel token refreshes | Fixed | From reading the code. One shared refresh, and an atomic file write |
| `GET /api/summary` unguarded | Fixed | No UI uses it. Other sites now get 403 |
| Failed Gmail reads dropped quietly | Not reproduced | 240 parallel reads, 0 failures. Now logs a count if it happens |
| Label total counts trashed threads | Closed | Total and list matched, 14 and 14. Worst case is an empty Clarify |
| Duration on a date-only task errors | Closed | Real test task accepted it (200) |
