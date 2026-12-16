# Set up your own dashboard

This guide takes you from a copy of the code to your own day on one page: weather, Todoist, your
calendar and, if you like, Gmail. Each step works on its own. Until a service is connected, its card stays hidden,
and with nothing connected at all you see the demo's sample data.

Weather, tasks and a read-only calendar take about 10 minutes. The full Google step (mail, and
editing events) adds about 15 minutes more, and it's optional. You need:

- a GitHub account (to copy the code), and either a Vercel account (free) or a computer with
  [Node.js 20+](https://nodejs.org);
- your calendar's secret iCal address (Google, Apple or Outlook), or the Google account whose
  calendar and mail you want to see;
- a Todoist account, if you use Todoist.

You never share your keys with anyone. Each one goes into your own deployment's settings, and the
dashboard talks to Google and Todoist directly. [Privacy](PRIVACY.md) lists what it reads and keeps.

**Contents**

1. [Get the code running](#1-get-the-code-running)
2. [Lock it down (hosted only)](#2-lock-it-down-hosted-only)
3. [Redis storage (hosted only)](#3-redis-storage-hosted-only)
4. [Weather](#4-weather) · 1 min
5. [Todoist](#5-todoist) · 2 min
6. [Calendar link](#6-calendar-link) · 2 min, read-only
7. [Google Calendar and Gmail](#7-google-calendar-and-gmail) · ~15 min, optional
8. [Optional extras](#8-optional-extras)
9. [Troubleshooting](#9-troubleshooting)

The steps run fastest first, so you see your own day within a few minutes and do the long Google
step only if you want mail too. Once it's running, **Settings → Connections** shows a "Get started"
checklist in the same order, with the same times, that ticks off each step as it starts working.

---

## 1. Get the code running

**Option A: on Vercel (recommended, works on your phone too).**

1. Fork this repository on GitHub (the **Fork** button, top right).
2. In Vercel, choose **Add New → Project**, import your fork and click **Deploy**. With no settings it
   deploys the demo.
3. Note your address, for example `https://your-dashboard.vercel.app`. You'll need it for Google.

Every setting below is added in **Vercel → your project → Settings → Environment Variables**. After
adding or changing one, redeploy (**Deployments → ⋯ → Redeploy**) so it takes effect.

**Option B: on your own computer.**

```bash
git clone https://github.com/<you>/Personal_Dashboard.git
cd Personal_Dashboard
npm install
cp .env.example .env.local
npm run dev
```

Open <http://localhost:3000>. Settings go into `.env.local` (one `NAME="value"` per line; this file is
never committed). Restart `npm run dev` after changing it.

## 2. Lock it down (hosted only)

> **Do this before connecting anything.** The dashboard has no login of its own. On Vercel, the only
> thing between the internet and your calendar and inbox is Vercel's own sign-in.

1. **Vercel → your project → Settings → Deployment Protection.**
2. Turn on **Vercel Authentication**, and make sure it covers your **production** address, not only
   previews. Pick the option that protects all deployments if your plan offers it.
3. **Check it:** open your address in a private browser window. You should land on a Vercel sign-in
   page, not the dashboard. If you see the dashboard, it isn't protected yet; don't continue.

Running only on your own computer? Skip this: the dashboard refuses requests from any address other
than this machine unless you list one in `ALLOWED_HOSTS`.

## 3. Redis storage (hosted only)

*About 3 minutes.* On Vercel, files don't persist between requests, so the dashboard keeps your
Google sign-in (and a few small notes, like conflicts you marked "fine") in Redis.

1. **Vercel → your project → Storage → Create** (or the **Marketplace**), choose **Upstash for Redis**
   and connect it to this project. The free plan is plenty.
2. That adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` to the project for you. Nothing to copy.
   (If you create the database on upstash.com instead, set `UPSTASH_REDIS_REST_URL` and
   `UPSTASH_REDIS_REST_TOKEN`.)
3. Redeploy.

On your own computer, skip this: the dashboard uses the gitignored `.data/` folder instead.

## 4. Weather

*About 1 minute.* No account or key: weather comes from [Open-Meteo](https://open-meteo.com).

```
DASHBOARD_WEATHER_ENABLED="true"
```

It also turns on by itself once Google, Todoist, a calendar link or the day note is set up. The page
asks your browser for your location (rounded to about 1 km, kept in a cookie). To set a fixed place instead:

```
DASHBOARD_LATITUDE="40.71"
DASHBOARD_LONGITUDE="-74.01"
DASHBOARD_TIMEZONE="America/New_York"
```

Optional while you're here: `DASHBOARD_USER_NAME="Your Name"` for the greeting.

## 5. Todoist

*About 2 minutes.*

1. In Todoist: your avatar → **Settings → Integrations → Developer**, then copy the **API token**.
2. Add it:

   ```
   TODOIST_API_TOKEN="…"
   ```

3. Optional: `TODOIST_FILTER` picks which tasks show (default `(today | overdue)`; any Todoist filter
   works).

Redeploy or restart. Today's tasks appear beside the calendar. The token can edit your Todoist, so
keep it private like a password; issuing a new one in Todoist invalidates the old.

## 6. Calendar link

*About 2 minutes. Read-only.* Most calendars publish a private address in iCal format. Paste it here
and your events show on My day and in the week strip, with no Google Cloud project and no sign-in.
It works for Google, Apple (iCloud) and Outlook calendars. Events from a link can't be edited,
dragged or answered from the dashboard; for that, connect Google (step 7).

1. Copy the calendar's secret address:
   - **Google Calendar:** on the web, **Settings → (your calendar) → Integrate calendar → Secret
     address in iCal format**.
   - **Apple (iCloud):** in the Calendar app, share the calendar as a **Public Calendar** and copy the
     `webcal://` link.
   - **Outlook:** **Settings → Calendar → Shared calendars → Publish a calendar**, then copy the
     **ICS** link.
2. Add it:

   ```
   ICAL_URLS="https://calendar.google.com/calendar/ical/…/private-…/basic.ics"
   ```

   Several calendars? Separate the addresses with commas.

Redeploy or restart. The address is a password to that calendar: anyone who has it can read your
events. Keep it in your deployment's settings only. The dashboard never shows it, logs it or sends
it to the browser, and errors name a link by its position ("Calendar link 2"). If it leaks, reset it
where you copied it (Google: **Reset**) and paste the new one.

Changes show within about five minutes (the dashboard keeps each link for five minutes; Google
itself may take a few hours to update its iCal feed).

## 7. Google Calendar and Gmail

*Optional, about 15 minutes.* This is the longest step, and it's optional: a calendar link (step 6)
already shows your calendar. Google adds Gmail (Messages, Waiting on, Clarify's to-do emails) and
lets you edit events, drag tasks onto the calendar and answer invitations. You create your own small
Google Cloud project, so your data goes straight from Google to your dashboard and nobody else's
app is involved.

**7.1 Create the project and turn on the APIs**

1. Go to <https://console.cloud.google.com> and create a project (any name, e.g. "My dashboard").
2. **APIs & Services → Library:** enable **Google Calendar API** and **Gmail API**.

**7.2 Set up the sign-in screen**

1. Open **Google Auth Platform** (in older consoles, **APIs & Services → OAuth consent screen**) and
   click **Get started**.
2. App name: anything, e.g. "My dashboard". Support email: your own.
3. Audience: **External**. (Internal is only for Google Workspace organizations.)
4. Finish the wizard. Leave the app in **Testing** for now; 7.6 covers the 7-day sign-in this
   brings and how to avoid it.
5. Under **Audience → Test users**, add the Google address whose calendar and mail you want.

**7.3 Create the credentials**

1. **Clients → Create client** (older consoles: **Credentials → Create credentials → OAuth client
   ID**). Type: **Web application**.
2. Under **Authorized redirect URIs**, add your address followed by `/api/auth/google/callback`:
   - hosted: `https://your-dashboard.vercel.app/api/auth/google/callback`
   - on your computer: `http://localhost:3000/api/auth/google/callback`

   (Add both if you use both.)
3. Create it and copy the **client ID** and **client secret**.

**7.4 Add them to the dashboard**

```
GOOGLE_CLIENT_ID="…apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="…"
DASHBOARD_BASE_URL="https://your-dashboard.vercel.app"
```

`DASHBOARD_BASE_URL` is your address with no trailing slash. Leave it out when running on your
computer; it defaults to `http://localhost:3000`. Redeploy or restart.

**7.5 Sign in**

Open **Settings → Connections** and click **Connect Google**. Two screens are expected here, and
neither is an error:

- **"Google hasn't verified this app."** It's your own app, so click **Advanced → Go to My dashboard
  (unsafe)**. Google shows this for any app in Testing.
- **The permission list.** The dashboard asks to view your calendars, edit events (so you can
  reschedule from the page), and read and organize your mail (labels and archive). It can't send or
  delete mail: the code refuses those calls, and a build check fails if anyone adds one.

Your calendar and messages now appear on My day. If you also set a calendar link for the same calendar,
each event shows once: Google's editable copy wins.

### 7.6 Stop the weekly sign-in

While your Google app is External and in **Testing**, Google ends its sign-in 7 days after you
connect ([Google's docs](https://developers.google.com/identity/protocols/oauth2#expiration)). The
dashboard counts those days: from day 6, My day shows a quiet **Google sign-in ends tomorrow ·
Reconnect** line, and **Settings → Connections** shows how old the sign-in is. Reconnecting takes a
few seconds and starts a new 7 days. If you miss it, the cards say **Reconnect Google** instead.

To stop it ending at all, you have two options. Neither is required.

- **A Personal project (new apps only).** When you set up the sign-in screen (7.2), Google may offer
  a **Personal** audience for apps only you use. Google says Personal apps aren't subject to the
  7-day test-user expiry and don't show the unverified-app screen
  ([Manage app audience](https://support.google.com/cloud/answer/15549945)). Only the Google account
  that created the project can sign in, and an existing External app can't be switched to
  Personal, so you'd create a new project and client. We haven't checked that every account type
  (for example a Google Workspace account whose admin restricts Gmail) offers it.
- **Publish the app** (**Audience → Publish app**). Google's 7-day rule is for Testing only. Because
  the dashboard reads Gmail, an unverified published app still shows the "Google hasn't verified
  this app" screen, and Google may ask you to verify it.

Once the sign-in no longer ends weekly, add `GOOGLE_OAUTH_PUBLISHED=true` to turn the day-6 warning
off. Without it the dashboard notices on its own after day 7 (the sign-in still works) and stops
warning until your next reconnect.

## 8. Optional extras

Each is independent. Details for all of them are in the [reference](REFERENCE.md).

| What | You get | Settings |
|---|---|---|
| Day note | A one-line summary of the day, written by Claude | `ANTHROPIC_API_KEY` (from console.anthropic.com) |
| AI help | Email triage, reply drafts, Clarify suggestions, Ramble | `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` (any OpenAI-compatible API) |
| Work and school channels | Slack, a work and a school inbox and calendars, through Composio | `COMPOSIO_API_KEY` plus one account per channel ([reference](REFERENCE.md#phase-4b--work-and-school-channels-composio)) |
| Notion in-tray | Notes from a Notion page or database in Clarify | `NOTION_TOKEN`, `NOTION_INTRAY_SOURCE` |
| Health | Hevy workouts and FatSecret nutrition on `/health` | `HEVY_API_KEY`; FatSecret per the [reference](REFERENCE.md#fatsecret-application-and-food-diary-connections) |
| Your health preferences | Rest days and preset nutrition goals | `NEXT_PUBLIC_HEALTH_REST_DAYS="wed,fri"`, `NEXT_PUBLIC_NUTRITION_GOALS="calories=2400,protein=150"` |
| Claude connection | Let Claude read your day (and, if you allow it, edit Todoist) | `DASHBOARD_MCP_TOKEN` ([reference](REFERENCE.md#claude-mcp)) |

Keys for AI services are billed by those services, to you.

## 9. Troubleshooting

- **A card is missing.** It hides until its service is connected. **Settings → Connections** says
  what's set up and what isn't.
- **A card says it couldn't load.** The notice at the top names the service and the cause. Most often
  it's a mistyped key or a redeploy that hasn't happened yet.
- **Google: "redirect_uri_mismatch".** The redirect URI in Google Cloud must match exactly,
  including `https` and no trailing slash. Check `DASHBOARD_BASE_URL` too.
- **Google: "Access blocked", "access_denied" or "not a test user".** Add your address under
  **Audience → Test users**.
- **Google: "invalid_client".** The client ID or secret is wrong or from another project. Copy both
  again from **Clients** into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then restart or redeploy.
- **Google: an API "isn't turned on" (SERVICE_DISABLED).** Enable **Google Calendar API** and **Gmail
  API** under **APIs & Services → Library** (7.1), wait a few minutes, and reload.
- **Google worked, then stopped after a week ("invalid_grant").** That's the Testing-mode limit;
  click **Reconnect Google**, and see 7.6 to stop it.
- **Is a source working right now?** **Settings → Connections** has a **Test** button on each row: one
  small read, nothing written.
- **Calendar link: "wasn't found (404)".** The secret address was reset or mistyped; copy it again
  into `ICAL_URLS`. A link that returns a web page instead of a calendar is usually the public
  address of a private calendar: use the *secret* one.
- **Google keeps asking to connect on Vercel.** Redis isn't set up (step 3), so the sign-in can't be
  saved.
- **"Not allowed." on your computer.** You opened it by a network address; use `localhost`, or add
  the address to `ALLOWED_HOSTS`.
