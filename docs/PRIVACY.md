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
| Optional: Composio, Notion, Hevy, FatSecret | What each section of the [reference](REFERENCE.md) lists | Composio: read state and archive only. Notion: an in-tray item's properties, or moving it to the trash. Hevy and FatSecret: nothing |

## Where things are kept

- **Your keys** live in your deployment's environment variables (or `.env.local` on your computer).
  If you turn on entering keys in Settings, they're saved encrypted in your own storage instead.
- **Your Google sign-in** (and FatSecret's, if connected) is stored in your own Redis database on a
  hosted deployment, or in the gitignored `.data/` folder on your computer. FatSecret's is encrypted.
- **Small notes** the page needs across devices go in the same place: conflicts you marked "fine",
  messages you put off with Later (the message's id and when it comes back, nothing else), AI suggestions (kept up to three days), and, if you use the AI features, short profiles of how you
  handle email and word tasks, plus the corrections you make to its suggestions. The email profile is
  built from your own mail only when you run `npm run email:profile`.
- **In your browser:** your settings (a cookie) and things like snoozed replies, hidden banners and
  Health check-ins (local storage). Your location, if you share it, is rounded to about 1 km and
  kept in a cookie.
- **Not stored:** your mail, events, tasks, workouts and meals. They're read fresh each time and
  cached in memory for a few minutes at most.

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
- **Everything:** delete your deployment and its Redis database, or the `.data/` folder locally.

## The public demo

The demo runs with no keys at all. It shows built-in sample data, can't connect to anything, and
every write is refused.
