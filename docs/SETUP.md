# Set up your own dashboard

This guide takes you from a copy of the code to your own day on one page: weather, Google Calendar,
Gmail and Todoist. Each step works on its own. Until a service is connected, its card stays hidden,
and with nothing connected at all you see the demo's sample data.

The core setup takes about 30–45 minutes, most of it the Google step. You need:

- a GitHub account (to copy the code), and either a Vercel account (free) or a computer with
  [Node.js 20+](https://nodejs.org);
- the Google account whose calendar and mail you want to see;
- a Todoist account, if you use Todoist.

You never share your keys with anyone. Each one goes into your own deployment's settings, and the
dashboard talks to Google and Todoist directly. [Privacy](PRIVACY.md) lists what it reads and keeps.

**Contents**

1. [Get the code running](#1-get-the-code-running)
2. [Lock it down (hosted only)](#2-lock-it-down-hosted-only)
3. [Redis storage (hosted only)](#3-redis-storage-hosted-only)
4. [Weather](#4-weather)
5. [Google Calendar and Gmail](#5-google-calendar-and-gmail)
6. [Todoist](#6-todoist)
7. [Optional extras](#7-optional-extras)
8. [Troubleshooting](#8-troubleshooting)

Once it's running, **Settings → Connections** shows a "Get started" checklist that ticks off steps
3–6 as each one starts working.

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

> **Do this before connecting anything.** A hosted dashboard holds your calendar and inbox, so
> something has to stand between the internet and it. Pick one of the three options below.
> Settings → Connections checks this for you: until the address asks for a sign-in, **Connect
> Google stays locked**.

**Option A: Vercel Authentication (recommended on Vercel).**

1. **Vercel → your project → Settings → Deployment Protection.**
2. Turn on **Vercel Authentication**, and make sure it covers your **production** address, not only
   previews. Pick the option that protects all deployments if your plan offers it. (Vercel's
   "Standard Protection" leaves the production and custom domains open.)
3. **Check it:** open your address in a private browser window. You should land on a Vercel sign-in
   page, not the dashboard. If you see the dashboard, it isn't protected yet; don't continue.

**Option B: the dashboard's own login (any host).** Set a password and a secret that signs the
session cookie, then redeploy:

```bash
npm run -s login:hash
```

Type a password (10+ characters). Put what it prints in `DASHBOARD_PASSWORD_HASH`, and a long random
string (for example the output of `openssl rand -base64 48`) in `DASHBOARD_SESSION_SECRET`.
`DASHBOARD_PASSWORD` (the password itself) works instead of the hash, but the hash keeps the password
out of your host's settings page. Every page then asks for the password; a browser stays signed in
for 30 days, and **Settings → About & advanced → Sign out** ends it. Wrong passwords are limited to
5 tries per 15 minutes. The login needs HTTPS (or `localhost`). Changing the password or the secret
signs every browser out.

**Option C: an auth proxy in front (Cloudflare Access, Tailscale Serve, authentik).** Set
`DASHBOARD_TRUST_PROXY_HEADER` to the header your proxy adds after its own sign-in, for example
`Cf-Access-Authenticated-User-Email` or `Tailscale-User-Login`. Requests without it are refused.
Only use this when the dashboard can't be reached **except** through the proxy: anyone who can
reach it directly could send the header themselves.

If a sign-in setting is wrong (too short, a malformed hash, a missing secret), the dashboard refuses
every request and says which setting to fix, instead of opening up.

**Escape hatch (dangerous).** `DASHBOARD_ALLOW_PUBLIC=true` skips the check and lets Google connect on
an address anyone can open. Anyone who finds the address can then read your calendar and inbox.
Use it only if you understand that, for example for a deployment holding test accounts.

Running only on your own computer? Skip this: the dashboard refuses requests from any address other
than this machine unless you list one in `ALLOWED_HOSTS` (a listed address counts as hosted, so the
check above applies to it).

## 3. Redis storage (hosted only)

On Vercel, files don't persist between requests, so the dashboard keeps your Google sign-in (and a
few small notes, like conflicts you marked "fine") in Redis.

1. **Vercel → your project → Storage → Create** (or the **Marketplace**), choose **Upstash for Redis**
   and connect it to this project. The free plan is plenty.
2. That adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` to the project for you. Nothing to copy.
   (If you create the database on upstash.com instead, set `UPSTASH_REDIS_REST_URL` and
   `UPSTASH_REDIS_REST_TOKEN`.)
3. Redeploy.

On your own computer, skip this: the dashboard uses the gitignored `.data/` folder instead.

## 4. Weather

No account or key: weather comes from [Open-Meteo](https://open-meteo.com).

```
DASHBOARD_WEATHER_ENABLED="true"
```

It also turns on by itself once Google, Todoist or the day note is set up. The page asks your browser for your
location (rounded to about 1 km, kept in a cookie). To set a fixed place instead:

```
DASHBOARD_LATITUDE="40.71"
DASHBOARD_LONGITUDE="-74.01"
DASHBOARD_TIMEZONE="America/New_York"
```

Optional while you're here: `DASHBOARD_USER_NAME="Your Name"` for the greeting.

## 5. Google Calendar and Gmail

This is the longest step. You create your own small Google Cloud project, so your data goes straight
from Google to your dashboard and nobody else's app is involved.

**5.1 Create the project and turn on the APIs**

1. Go to <https://console.cloud.google.com> and create a project (any name, e.g. "My dashboard").
2. **APIs & Services → Library:** enable **Google Calendar API** and **Gmail API**.

**5.2 Set up the sign-in screen**

1. Open **Google Auth Platform** (in older consoles, **APIs & Services → OAuth consent screen**) and
   click **Get started**.
2. App name: anything, e.g. "My dashboard". Support email: your own.
3. Audience: **External**. (Internal is only for Google Workspace organizations.)
4. Finish the wizard. Leave the app in **Testing** for now; 5.6 covers the 7-day sign-in this
   brings and how to avoid it.
5. Under **Audience → Test users**, add the Google address whose calendar and mail you want.

**5.3 Create the credentials**

1. **Clients → Create client** (older consoles: **Credentials → Create credentials → OAuth client
   ID**). Type: **Web application**.
2. Under **Authorized redirect URIs**, add your address followed by `/api/auth/google/callback`:
   - hosted: `https://your-dashboard.vercel.app/api/auth/google/callback`
   - on your computer: `http://localhost:3000/api/auth/google/callback`

   (Add both if you use both.)
3. Create it and copy the **client ID** and **client secret**.

**5.4 Add them to the dashboard**

```
GOOGLE_CLIENT_ID="…apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="…"
DASHBOARD_BASE_URL="https://your-dashboard.vercel.app"
```

`DASHBOARD_BASE_URL` is your address with no trailing slash. Leave it out when running on your
computer; it defaults to `http://localhost:3000`. Redeploy or restart.

**5.5 Sign in**

Open **Settings → Connections** and click **Connect Google**. Two screens are expected here, and
neither is an error:

- **"Google hasn't verified this app."** It's your own app, so click **Advanced → Go to My dashboard
  (unsafe)**. Google shows this for any app in Testing.
- **The permission list.** The dashboard asks to view your calendars, edit events (so you can
  reschedule from the page), and read and organize your mail (labels and archive). It can't send or
  delete mail: the code refuses those calls, and a build check fails if anyone adds one.

Your calendar and messages now appear on My day.

### 5.6 Stop the weekly sign-in

While your Google app is External and in **Testing**, Google ends its sign-in 7 days after you
connect ([Google's docs](https://developers.google.com/identity/protocols/oauth2#expiration)). The
dashboard counts those days: from day 6, My day shows a quiet **Google sign-in ends tomorrow ·
Reconnect** line, and **Settings → Connections** shows how old the sign-in is. Reconnecting takes a
few seconds and starts a new 7 days. If you miss it, the cards say **Reconnect Google** instead.

To stop it ending at all, you have two options. Neither is required.

- **A Personal project (new apps only).** When you set up the sign-in screen (5.2), Google may offer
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

## 6. Todoist

1. In Todoist: your avatar → **Settings → Integrations → Developer**, then copy the **API token**.
2. Add it:

   ```
   TODOIST_API_TOKEN="…"
   ```

3. Optional: `TODOIST_FILTER` picks which tasks show (default `(today | overdue)`; any Todoist filter
   works).

Redeploy or restart. Today's tasks appear beside the calendar. The token can edit your Todoist, so
keep it private like a password; issuing a new one in Todoist invalidates the old.

## 7. Optional extras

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

## 8. Troubleshooting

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
  API** under **APIs & Services → Library** (5.1), wait a few minutes, and reload.
- **Google worked, then stopped after a week ("invalid_grant").** That's the Testing-mode limit;
  click **Reconnect Google**, and see 5.6 to stop it.
- **Is a source working right now?** **Settings → Connections** has a **Test** button on each row: one
  small read, nothing written.
- **Google keeps asking to connect on Vercel.** Redis isn't set up (step 3), so the sign-in can't be
  saved.
- **"Not allowed." on your computer.** You opened it by a network address; use `localhost`, or add
  the address to `ALLOWED_HOSTS`.
