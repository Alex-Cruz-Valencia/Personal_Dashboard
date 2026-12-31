# Changelog

What changed in each release, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). The version is `version` in `package.json`, shown in
Settings → About & advanced; Docker images are tagged with it (`ghcr.io/<owner>/<repo>:0.1.0`, see
[docs/SETUP.md → Run with Docker](docs/SETUP.md#run-with-docker), "Releases").

When you open a pull request, add a line under **Unreleased** if people running their own copy would notice the change.

## [Unreleased]

### Added

- CI on every pull request and push to `main`: the never-send check, lint, types and tests
  (`.github/workflows/ci.yml`). No secrets, no network.
- This changelog, a security policy (`SECURITY.md`, private reports through GitHub) and issue forms for bugs and ideas.
- Settings → About & advanced shows the app version next to the commit.
- Settings → General → Single-key shortcuts (`?keys=off`) turns off every letter shortcut (J, Q, ?, ⇧P and the
  letters in the reviews, Clarify, Messages and the task menu); ⌘K, ⌘Z, Esc and the arrows keep working
  (WCAG 2.1.4).

### Changed

- Calendar event text fits its block, like Google Calendar: short events use smaller type with the time on the same
  line and no longer cover the next event, and longer names wrap when there's room. The week grids are a little taller.
- Vercel builds only `main` (`vercel.json`): pull request branches no longer make preview deployments, and a
  push to `main` that changes only docs (`*.md`, `docs/`, `.github/`) is skipped. This keeps a busy day under
  Vercel's daily deployment limit. To preview a branch, run `vercel deploy` yourself.
- The hosted public demo is retired; the README points to running it locally with no keys, which is the same demo.
- My day shows one prompt at a time above the messages bar (a failed source, the resume note, the day or weekly
  review, "Do next", or what changed since you last looked), with a quiet "n more" for the rest. The task
  suggestion is now called "Do next" (the calendar keeps "Next up" for the next event), moves there from the task
  card, and picks the same task as the MCP's `get_focus`. While the Overdue group shows, the overdue chip and the morning review banner stand down.
- The dashboard MCP's instructions and tool descriptions say "the user" instead of a hard-coded name, so a
  self-hosted copy doesn't tell Claude someone else's name.
- Event alerts skip events you declined or haven't answered, and go out at the event's own Google reminder
  (within the hour) instead of always 10 minutes before.
- Every doc brought in line with the code; the settings table in `docs/REFERENCE.md` is generated from the settings
  registry (`npm run docs:settings`), and a test fails while it's stale.

### Fixed

- A rescheduled event no longer shows at both its old and new time while a work, school or linked calendar catches up.
- A stray merge marker in `globals.css`.

## [0.1.0] - 2026-12-16

The first public release: MIT-licensed, with a Docker image for amd64 and arm64 on GHCR.

### Added

- **My day:** a scenic top card (greeting, clock, weather with a day's temperature curve), the day calendar across
  every Google calendar and read-only calendar links (`ICAL_URLS`), Todoist tasks styled like Todoist, a week strip,
  and a messages bar across personal Gmail plus Slack and work/school mail through Composio.
- **Calendar:** overlap lanes, conflicts, tight turnarounds and back-to-back runs; Join from the readout; unanswered
  invites hold no time; a Google-style event card with RSVP, editing and meeting prep (recent threads and tasks with
  the guests, no AI); all-day banners; "That's the day" with Tomorrow at a glance; event alerts; a focus timer.
- **Planning, never booking:** drag a task onto the calendar or pick a free slot ("Put on calendar…"); free gaps,
  deadlines at risk and "Next up" are named, never written to your calendar.
- **Tasks:** Todoist's menu, editor and quick-add composer; Quick Add (press Q, Todoist parses the line); an Overdue
  group with Reschedule all; "Moved 3×" for tasks that keep slipping; Today's one thing; resume notes; "N done today".
- **Reviews:** a morning and night Day review (the night one closes the day), and a weekly review (done, slipped, week
  ahead, Inbox).
- **Clarify:** a wide list for rough Inbox tasks, to-do email (personal, work, school) and Notion in-tray notes, with
  an AI suggestion first, Accept or Change, bulk apply and one undo; it asks when it can't tell and learns from
  corrections.
- **Messages:** the whole inbox, newest first; a row opens in place to the full message; Later presets synced across
  devices; Make task, Add task and archive; Waiting on others; AI summaries screened for injected content.
- **AI (optional):** any OpenAI-compatible model or Claude through the dashboard's MCP for triage, drafts (saved as
  Gmail drafts only), Task Assist, Ramble and Clarify; every write waits for a click.
- **Dashboard MCP:** Claude can read the day, the focus, messages, the week and the Clarify queue; Todoist writes when
  turned on; a read-only token, a content-free access log and Claude chat sign-in.
- **Health:** Hevy training and strength progression, FatSecret nutrition, and local check-ins for water, sleep and
  recovery.
- **Settings:** a Settings page with Connections (state, last read, Test, keys entered in the page and stored
  encrypted), ⌘K to jump to any page or setting, export/import, privacy mode for screen sharing, themes (System,
  Daylight, light palettes, Glass), sky themes, card opacity and a widgets layout prototype.
- **Resilience:** nothing fails quietly (every failed read names its cause and fix); last good data "as of" when a
  read fails; the auto-refresh waits while you're mid-action; a warning before Google's 7-day test sign-in ends.
- **Hosting:** Vercel with a Deploy button that sets up Redis, Docker and Compose, an optional built-in login, Connect
  Google only behind a sign-in, and a Get started checklist with a setup guide.

### Security

- Email is never sent and never deleted: Gmail send, batch and delete calls are refused in code and by a check that
  runs before every build and lint.
- Every write route refuses cross-site requests; non-local hosts are refused unless allowed; secrets stay on the
  server and out of logs.

[Unreleased]: https://github.com/Alex-Cruz-Valencia/Personal_Dashboard/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/Alex-Cruz-Valencia/Personal_Dashboard/releases/tag/v0.1.0
