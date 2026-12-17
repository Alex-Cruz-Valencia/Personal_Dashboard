# Contributing

Thanks for helping. This is a personal dashboard that others can run as their own, so changes are judged by
one question: does it help someone see what needs them today and deal with it there?

## Before you open a pull request

```bash
npm ci
npx next typegen
npx tsc --noEmit   # types
npm test           # vitest, src/**/*.test.ts
npm run lint       # eslint, then the never-send check
npm run build      # also runs the never-send check first
```

CI (`.github/workflows/ci.yml`) runs the same checks, except the build, on every pull request; it needs no
secrets.

- **Tests.** Pure logic in `src/lib` gets a test with any change. Keep it pure where you can, so it's testable.
- **The never-send check.** `scripts/check-no-send.mjs` refuses any code that names a Gmail send or delete
  endpoint, or a Composio tool that sends, posts, drafts or deletes. Don't work around it: the dashboard writes
  drafts and archives mail, and never sends or deletes it (see `src/lib/google/no-send.ts`).
- **Write routes** start with `rejectCrossSite(request)`, validate path ids, and check the source is configured
  so a deployment without keys fails closed. Routes that return people's text also call `rejectInPrivacy`.
- **AI routes** go through `guardAi()` and `src/lib/llm/client.ts`, validate the model's output on the server,
  and never write without a click.
- **Settings** are defined once in `src/lib/settings-registry.ts`. After adding or changing one, run
  `npm run docs:settings` to refresh the table in `docs/REFERENCE.md`; a test fails until you do.

## No personal data

Never commit real names, addresses, schedules, account ids, calendar ids, tokens or screenshots with personal
content, in code, tests, docs or fixtures. Use invented examples ("Sam", "Standup", `slack_red-castle`).
Personal values come from environment variables or the gitignored `.data/` folder. `.env.local` is never
committed.

## Docs

- **Design decisions get logged.** A change that is a product or design choice (a new UI pattern, a behavior
  tradeoff, a naming or copy call, a security or architecture decision users will notice) adds an entry at the
  top of [`DESIGN_LOG.md`](DESIGN_LOG.md): problem, decision, reasoning, alternatives, tradeoffs. Bug fixes with
  no real alternative don't need one.
- Work you defer goes in [`BACKLOG.md`](BACKLOG.md).
- A new environment variable goes in `.env.example` and [`docs/REFERENCE.md`](docs/REFERENCE.md) (and
  [`docs/SETUP.md`](docs/SETUP.md) if most people need it); a new route gets a row in REFERENCE's endpoints
  table.
- Anything new the dashboard reads, stores or sends goes in [`docs/PRIVACY.md`](docs/PRIVACY.md) and the
  in-app privacy page (`src/app/privacy/page.tsx`), kept in step.
- [`CLAUDE.md`](CLAUDE.md) holds the rules and invariants for coding agents (and is a good map for people too).
  Keep it current, not historical.

## Pull requests

- One topic per pull request, from a branch, against `main`. Merged as a squash.
- Title in plain words, saying what changes for the user ("Quick Add: press Q, type one line").
- The description says what changed, why, how you checked it, and anything not verified. Screenshots for
  visual changes (with sample data).
- If people running their own copy would notice the change, add a line under **Unreleased** in
  [`CHANGELOG.md`](CHANGELOG.md).
- Keep CI and the Vercel preview green where you can; say so if a check fails for a reason outside the change.

Security problems go through GitHub's private reporting, never a public issue: see [SECURITY.md](SECURITY.md).

By contributing you agree your work is released under the [MIT License](LICENSE).
