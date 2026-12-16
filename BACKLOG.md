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

### B-15. Finish Clarify for the Saturday session
- **Problem:** Clarify turns one rough item into one thing, from two sources, and guesses when it
  can't tell. The weekly session needs it to ask, to split an item into several outcomes, to fill
  in every field, and to cover every inbox and the Notion in-tray.
- **Plan (one PR each):** 1. clarifying questions (#104); 1b. a wide list in any order with bulk
  apply and one undo (from trying #104: one-at-a-time felt trapping); 2. fully specified tasks and
  events (sections, duration, labels, calendar choice, conflict warning, "waiting" with who and
  when; shipped, 2026-12-07); 3. several outcomes per item, written together with one undo (shipped, 2026-12-07); 4. school and DALI to-do
  mail through Composio (shipped, 2026-12-07: no drafts or trash there, archive only); 5. a Saturday batch of proposals (MCP tools first, cron later if wanted; `get_clarify_queue` shipped 2026-12-07);
  6. the Notion Notes in-tray (shipped 2026-12-07, own integration token); 7. session polish (keys, come back later, an end-of-session summary; shipped 2026-12-07).
  Learning from corrections stays a proposal.
- **Open decisions:** drafts and trash on school/DALI mail (the hard no-send rule blocks Composio
  drafts today), whether the to-do label has the same name in every inbox, and whether Clarify
  needs its own AI hourly allowance. Notion isn't in the Connections panel yet.
- **Impact / effort:** High on Saturdays / L in total

## Next

Nothing ordered. Pick from Later.

## Later

### B-19. Add the Docker release workflow
- **Problem:** the image release workflow (C57) couldn't be pushed: the GitHub sign-in used for it lacks
  the `workflow` scope. Until it lands, no image is published to GHCR, and Compose builds the checkout.
- **To do:** run `gh auth refresh -h github.com -s workflow`, then add the YAML from
  [SETUP.md → Run with Docker → Releases](docs/SETUP.md#run-with-docker) as
  `.github/workflows/release-image.yml`, cut `v0.1.0`, and make the GHCR package public.
- **Effort:** S.

### B-18. Weekly review: the rest of the GTD pass
The thin weekly review (DESIGN_LOG 2026-12-16) has Done, Slipped, Week ahead and Inbox. Left out on purpose until
it proves it gets used: deferral counts on Slipped (from `lib/deferrals.ts` once merged), Waiting on threads,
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
  "not read here yet"; the page's own "Reconnect Google" fix links still return to My day, not Settings.
- **Idea:** route Health and Clarify reads through the same off list; keep the last-read records in Redis
  like the MCP last call; point `authFix("google")` at `/api/auth/google?return=settings` once Settings is
  in the nav rail (phase 3).
- **Impact / effort:** Low to medium / S each

### B-6. Meeting prep
- **Problem:** finding the context for the next meeting means searching mail and docs by hand.
- **Idea:** before a meeting, show recent emails with the guests, linked docs and related tasks.
- **Open question:** this sends more to the model, against the "send the minimum" rule. It may work
  with plain search and no AI.
- **Impact / effort:** Medium to high on busy days / L
- **Status:** partly shipped 2026-12-16 with plain search and no AI (event card "Prep": recent threads with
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

- **A "does today fit" capacity line (from B-3).** Knowing whether there's enough time rarely changes
  anything; the value is in placing tasks. Dropped before building.

- **New data sources (Slack, finances).** More to look at, when the real problem is deciding
  what to do with what's already here. Revisit once B-3 and B-4 have shipped.

Health now has a separate `/health` page (2026-11-07), with real Hevy training
history and browser-local check-ins. The choice of nutrition, sleep and
activity sources remains future work.

## Done

| ID | Item | PR | Date |
| --- | --- | --- | --- |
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
