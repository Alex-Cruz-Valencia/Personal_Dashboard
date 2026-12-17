# Morning Dashboard

One page for the day: your calendar beside your tasks, the weather, and the messages that need you.
Built to be glanced at over coffee and acted on without opening five apps.

**[Try the demo](https://personal-dashboard-demo-phi.vercel.app)** (sample data, nothing to sign in to) ·
**[Set up your own](docs/SETUP.md)** · [Reference](docs/REFERENCE.md)

![The dashboard in demo mode: greeting, weather curve, today's calendar beside today's tasks](docs/images/demo-light.png)

<details>
<summary>Dark mode</summary>

![The same day in dark mode](docs/images/demo-dark.png)

</details>

## What it does

- **Calendar and tasks side by side.** Google Calendar (every calendar you can see), or any calendar's
  read-only iCal link, next to Todoist. Drag a task onto the day, edit events and tasks in place, press
  **Q** to add a task in one line, and see the week ahead below.
- **Reviews that close the loop.** A morning pass over what's overdue, a night review that closes the
  day, a Friday weekly review, and Clarify for sorting what isn't a task yet.
- **What did I miss?** Conflicts, tight turnarounds, overdue tasks and replies waiting, rolled up in
  one line. Gmail threads open in place; archive, label or snooze them from the page.
- **Weather that matters to the day.** An hourly curve, rain timed against your meetings, sunset.
  No key needed.
- **Optional AI help**, on your own key: a one-line note on the day's shape, email triage, reply
  *drafts*, and turning a spoken ramble into tasks. Every write waits for your click.
- **Optional extras:** Slack and work or school mail through Composio, a Notion in-tray, Hevy
  workouts and FatSecret nutrition on a Health page, and a connection that lets Claude read your day.

Each service is independent: connect only what you use, and the rest stays out of the way.

## Your data stays yours

- **You host it.** Your copy talks to Google, Todoist and the rest directly, with keys only you hold.
  There's no shared server and no account with anyone else.
- **It never sends email.** Replies are saved as Gmail drafts. The code refuses Gmail's send, trash
  and delete calls, and the build fails if anyone adds one.
- **Nothing to leak by default.** With nothing configured it shows sample data, and every write route
  refuses to run. That's exactly what the public demo is.
- **Lock it before you connect it.** On a hosted address, Connect Google stays locked until the
  dashboard checks that a sign-in stands in front of it: your host's (Vercel Authentication), an auth
  proxy, or the optional built-in password login.

The [privacy page](docs/PRIVACY.md) lists exactly what your copy reads, stores and sends.

## Get started

The [setup guide](docs/SETUP.md) walks through it in about 30–45 minutes: deploy, lock it down, then
weather, Todoist, a calendar link, and optionally Google. Once it's running, **Settings → Connections** ticks off each step as it
starts working.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAlex-Cruz-Valencia%2FPersonal_Dashboard&project-name=morning-dashboard&repository-name=morning-dashboard&env=DASHBOARD_TIMEZONE&envDefaults=%7B%22DASHBOARD_TIMEZONE%22%3A%22America%2FLos_Angeles%22%7D&envDescription=Your%20time%20zone%2C%20like%20America%2FNew_York%20%28not%20a%20secret%29.%20Add%20keys%20only%20after%20the%20setup%20guide%20has%20you%20lock%20the%20deployment.&envLink=https%3A%2F%2Fgithub.com%2FAlex-Cruz-Valencia%2FPersonal_Dashboard%2Fblob%2Fmain%2Fdocs%2FSETUP.md%231-get-the-code-running&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22upstash%22%2C%22productSlug%22%3A%22upstash-kv%22%2C%22protocol%22%3A%22storage%22%7D%5D)

The button asks for your time zone, adds a free Upstash Redis database (step 3 of the guide, done for you)
and gives you the demo on your own address. Follow the guide from step 2 to make it yours.

Prefer your own server? [Run it with Docker](docs/SETUP.md#run-with-docker).

To try it locally instead:

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. With nothing configured you'll see the demo.

## Built with

Next.js 16 (App Router), React 19, TypeScript and Tailwind 4. Tests run with `npm test` (Vitest).
Design decisions and their tradeoffs are logged in [DESIGN_LOG.md](DESIGN_LOG.md); open ideas are in
[BACKLOG.md](BACKLOG.md); what changed in each release is in [CHANGELOG.md](CHANGELOG.md). Want to help? See
[CONTRIBUTING.md](CONTRIBUTING.md). Found a security problem? Report it privately ([SECURITY.md](SECURITY.md)).

## License

[MIT](LICENSE).
