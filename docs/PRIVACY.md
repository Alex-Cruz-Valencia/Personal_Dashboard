# Privacy

Morning Dashboard is software you run yourself. Nobody else operates a server for it, so there is no
company or maintainer that receives your data. This page explains what *your* copy reads, where it
keeps things, and what leaves it.

## What it reads

Only the services you connect, using keys you add to your own deployment:

| Service | What it reads | What it can change |
|---|---|---|
| Google Calendar | Events on every calendar your account can see | Events you edit, move, delete or answer from the page (one occurrence at a time) |
| Calendar link (`ICAL_URLS`) | The events in the iCal feed you give it, from today through the next six days | Nothing: read-only. The address is kept server-side, never logged or shown |
| Gmail | Inbox messages, sent threads waiting on a reply, your labels | Labels, archive, read state, and drafts. **Never sends, trashes or deletes.** |
| Todoist | Your tasks and projects | Tasks you add, edit or complete |
| Open-Meteo | Weather for your location (no account) | Nothing |
| Optional: Composio, Notion, Hevy, FatSecret | What each section of the [reference](REFERENCE.md) lists | Composio: read state, archive, and taking a thread off your to-do label (Clarify). Notion: an in-tray note's Status, Type and Project, or moving it to Notion's trash and back; never creates, moves, edits the text of, or permanently deletes a page. Hevy and FatSecret: nothing |

**Claude (optional).** If you set an MCP token, Claude (Claude Code on your computer, or Claude chat through
a connection you approve) can read the same day, messages, week, health summary and Clarify list. With
writes turned on and the main token, it can also add, edit, complete and reopen Todoist tasks; never delete
them, send anything or book calendar time. A second, read-only token can't write at all.

## Where things are kept

- **Your keys** live in your deployment's environment variables (or `.env.local` on your computer).
  If you turn on entering keys in Settings, they're saved encrypted (AES-256-GCM, under your own
  `DASHBOARD_SECRETS_KEY`) in your own storage instead, and never shown again.
- **Calendar links** (`ICAL_URLS`) are environment variables like your keys: each address works like a
  password to its calendar, so it's never logged, shown on the page or included in an error.
- **Your Google sign-in** (and FatSecret's, if connected) is stored in your own Redis database on a
  hosted deployment, or in the gitignored `.data/` folder on your computer. FatSecret's is encrypted.
  Claude chat's connection keeps only hashes of its codes and tokens, removed when you disconnect.
- **Small notes the page needs across devices** go in the same place, each with a short life:
  - conflicts you marked "fine" (two days);
  - messages you put off with Later: the message's id and when it comes back, nothing else;
  - today's (and tomorrow's) one thing: a task id and its name, three days;
  - how many times each task has been moved to a later day: task ids and counts only, 60 days;
  - AI suggestions and summaries (up to three days), and, if you use the AI features, short profiles of
    how you handle email and how you word tasks, plus the corrections you make to its suggestions (60
    days, no message text). The profiles are built from your own mail and tasks only when you run
    `npm run email:profile` or `npm run task:profile`;
  - a log of Claude's calls through the MCP (the last 200, 14 days): time, tool, which token, whether it
    worked, and a task id for a task change. Never what was asked or answered.
- **In your browser:** your settings (a cookie), and in local storage things like snoozed replies,
  hidden banners, the Focus timer, a closed day, Clarify's "later" list and Health check-ins. "Since you
  last looked" keeps only scrambled fingerprints (hashes) of message, event and task ids and a time, never
  their content. Your location, if you share it, is rounded to about 1 km and kept in a cookie. Meeting
  prep keeps subjects and dates for the open tab only.
- **The optional built-in login** sets one cookie, `dash_session`: signed, httpOnly, 30 days. It holds no
  password.
- **Exporting settings** (About & advanced) downloads a file of your settings and browser-saved state to
  your own device; nothing is uploaded.
- **Not stored:** your mail, events, tasks, notes, workouts and meals. They're read fresh each time and
  cached in memory for a few minutes at most (today's tasks and calendar up to three hours, so a failed
  read can show the last good one).

## What leaves your copy

- **To the services themselves**, to read and make the changes you ask for.
- **To an AI provider, only if you add one.** With `ANTHROPIC_API_KEY` or an `LLM_*` key, the page
  sends the minimum it needs for that feature (for example an email's sender, subject and preview for
  triage, or a task's title for Task Assist) to the provider you chose, under that provider's terms.
  Without those keys, nothing goes to any AI service.
- **Nothing else.** No analytics, tracking or telemetry. Your host (for example Vercel) keeps its own
  request logs; the dashboard doesn't log message bodies or tokens.

## Removing your data

- **Google:** Settings → Connections → Disconnect, then remove the app at
  <https://myaccount.google.com/permissions>.
- **Todoist and the rest:** delete the key from your environment. To be thorough, issue a new token
  in that service so the old one stops working.
- **Claude:** Settings → About & advanced → Disconnect Claude chat; remove the MCP tokens from your
  environment.
- **Everything:** delete your deployment and its Redis database, or the `.data/` folder locally.

## Demo mode

With no keys at all, the dashboard runs as a demo. It shows built-in sample data, can't connect to anything, and
every write is refused.
