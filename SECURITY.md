# Security policy

This dashboard reads your calendar, inbox and tasks, so security reports are welcome and taken seriously.

## Report a vulnerability privately

Please **don't open a public issue** for a security problem. Report it privately through GitHub instead:
[Report a vulnerability](https://github.com/Alex-Cruz-Valencia/Personal_Dashboard/security/advisories/new)
(the repository's **Security** tab → **Report a vulnerability**). Only the maintainer sees it.

Include what you found, how to reproduce it, and what someone could do with it. Never include real tokens,
mail or calendar data; invented examples are enough. You'll get an answer within a week, and credit in the
advisory and the [changelog](CHANGELOG.md) if you want it.

## What's in scope

- The code in this repository and the Docker image built from it (`ghcr.io/alex-cruz-valencia/personal_dashboard`).
- Especially anything that would let the dashboard **send or delete email**, write to a calendar or task list
  without a click, reach a deployment without its protection or login, leak a key or token to the browser or a
  log, or let text from a message or event steer the AI or the MCP server.

Your own deployment's hosting, accounts and keys are yours to secure; [docs/SETUP.md](docs/SETUP.md) →
"Lock it down" covers what the app expects.

## Supported versions

Only the latest release and `main` get fixes. Check yours in Settings → About & advanced.
