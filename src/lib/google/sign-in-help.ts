/**
 * Google sign-in, in words: what each OAuth error means and the one thing that fixes it, and when a
 * Testing-mode sign-in is about to end. Pure (no server imports), so pages, routes and tests share it.
 *
 * Google's docs (developers.google.com/identity/protocols/oauth2): a project whose consent screen is
 * External and in "Testing" gets refresh tokens that expire 7 days after consent. Personal projects
 * and published apps don't (support.google.com/cloud/answer/15549945).
 */

import { SETUP_GUIDE } from "@/lib/first-run";

export type GoogleErrorCode =
  | "redirect_uri_mismatch"
  | "access_denied"
  | "invalid_client"
  | "service_disabled"
  | "invalid_grant"
  | "state_mismatch"
  | "other";

/** Anchors in docs/SETUP.md. Renaming one of its headings means updating these. */
export const SETUP_ANCHORS = {
  google: "7-google-calendar-and-gmail",
  expiry: "76-stop-the-weekly-sign-in",
  troubleshooting: "9-troubleshooting",
} as const;

export const setupLink = (anchor: keyof typeof SETUP_ANCHORS) => `${SETUP_GUIDE}#${SETUP_ANCHORS[anchor]}`;

export interface GoogleErrorHelp {
  code: GoogleErrorCode;
  /** What happened, one sentence without a full stop. */
  reason: string;
  /** The exact fix. */
  fix: string;
  /** The SETUP.md section that walks through it. */
  guide: string;
}

const HELP: Record<GoogleErrorCode, Omit<GoogleErrorHelp, "code">> = {
  redirect_uri_mismatch: {
    reason: "Google doesn't know this dashboard's sign-in address (redirect_uri_mismatch)",
    fix: "In Google Cloud → Clients → your client → Authorized redirect URIs, add this site's address followed by /api/auth/google/callback, exactly (https, no trailing slash), and check DASHBOARD_BASE_URL matches it.",
    guide: setupLink("google"),
  },
  access_denied: {
    reason: "Google didn't grant access (access_denied)",
    fix: "If you cancelled, connect again. Otherwise add this Google address under Google Auth Platform → Audience → Test users, then connect again.",
    guide: setupLink("google"),
  },
  invalid_client: {
    reason: "Google didn't accept the app's client ID or secret (invalid_client)",
    fix: "Copy the client ID and secret again from Google Cloud → Clients into GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (locally and on your host), then restart or redeploy.",
    guide: setupLink("google"),
  },
  service_disabled: {
    reason: "The Google Calendar API or Gmail API isn't turned on in your Google Cloud project",
    fix: "In Google Cloud → APIs & Services → Library, enable Google Calendar API and Gmail API, wait a few minutes, then reload.",
    guide: setupLink("google"),
  },
  invalid_grant: {
    reason: "Google ended the sign-in (invalid_grant): Testing-mode sign-ins last 7 days, or access was revoked",
    fix: "Reconnect Google. To stop it ending every week, see the setup guide.",
    guide: setupLink("expiry"),
  },
  state_mismatch: {
    reason: "The sign-in took too long or was started in another tab",
    fix: "Start it again from this page, within 10 minutes.",
    guide: setupLink("troubleshooting"),
  },
  other: {
    reason: "Google didn't finish the sign-in",
    fix: "Try again. If it keeps failing, check the troubleshooting steps.",
    guide: setupLink("troubleshooting"),
  },
};

const KNOWN: readonly GoogleErrorCode[] = ["redirect_uri_mismatch", "access_denied", "invalid_client", "service_disabled", "invalid_grant", "state_mismatch"];

/**
 * The code in whatever Google or our own flow said: a callback `?error=`, a token-endpoint message
 * ("Google token endpoint: invalid_client Unauthorized") or an API error reason. Never echoes it back.
 */
export function googleErrorCode(raw: string | null | undefined): GoogleErrorCode {
  if (!raw) return "other";
  const s = raw.toLowerCase();
  if (/service_disabled|accessnotconfigured|has not been used in project|is disabled/.test(s)) return "service_disabled";
  for (const code of KNOWN) if (s.includes(code)) return code;
  if (s.includes("unauthorized_client") || s.includes("deleted_client")) return "invalid_client";
  return "other";
}

export function googleErrorHelp(code: GoogleErrorCode): GoogleErrorHelp {
  return { code, ...HELP[code] };
}

/** `?google=error:<code>` back into help; anything unknown is "other", never shown raw. */
export function helpFromParam(param: string | null | undefined): GoogleErrorHelp | null {
  if (!param?.startsWith("error:")) return null;
  return googleErrorHelp(googleErrorCode(param.slice(6)));
}

/**
 * A Google API error body's reason (AIP-193 ErrorInfo, or the older `errors[].reason`), e.g.
 * "SERVICE_DISABLED" / "accessNotConfigured". Null when there's none.
 */
export function googleApiReason(body: unknown): string | null {
  const err = (body as { error?: { details?: unknown; errors?: unknown } } | null)?.error;
  if (!err || typeof err !== "object") return null;
  if (Array.isArray(err.details)) {
    for (const d of err.details) {
      const reason = (d as { reason?: unknown })?.reason;
      if (typeof reason === "string") return reason;
    }
  }
  if (Array.isArray(err.errors)) {
    const reason = (err.errors[0] as { reason?: unknown })?.reason;
    if (typeof reason === "string") return reason;
  }
  return null;
}

export const isServiceDisabled = (body: unknown) => googleErrorCode(googleApiReason(body)) === "service_disabled";

/* ---------- The 7-day Testing-mode sign-in ---------- */

/** Refreshed tokens keep the original consent date, when there was one (old records have none). */
export function withConnectedAt<T extends object>(tokens: T, connectedAt: number | undefined): T & { connectedAt?: number } {
  return typeof connectedAt === "number" ? { ...tokens, connectedAt } : tokens;
}

const DAY = 86_400_000;
export const TESTING_TOKEN_DAYS = 7;
/** From this age on, say the sign-in is about to end. */
export const WARN_FROM_DAYS = 6;

export type SignInAge =
  /** Signed in before the dashboard kept the date, or the app is published / Personal. */
  | { state: "unknown" }
  /** Less than six days old (or, past seven and still working, evidently not in Testing). */
  | { state: "fine"; endsAt: number | null }
  /** Six to seven days old: the sign-in ends within a day if the app is in Testing. */
  | { state: "ending"; endsAt: number };

/**
 * How old the sign-in is against Testing mode's 7 days. `published` (GOOGLE_OAUTH_PUBLISHED) turns the
 * warning off. Past 7 days nothing is said: a Testing sign-in would have failed by then (and shows
 * Reconnect through the usual auth error), so one still working means the app isn't in Testing.
 */
export function signInAge(connectedAt: number | null | undefined, now: number, published = false): SignInAge {
  if (published || typeof connectedAt !== "number" || !Number.isFinite(connectedAt) || connectedAt > now + DAY) return { state: "unknown" };
  const endsAt = connectedAt + TESTING_TOKEN_DAYS * DAY;
  const age = now - connectedAt;
  if (age >= WARN_FROM_DAYS * DAY && now < endsAt) return { state: "ending", endsAt };
  return { state: "fine", endsAt: now < endsAt ? endsAt : null };
}

/** "today at 3:40pm" / "tomorrow at 9:05am", in the viewer's time zone. */
export function endsWhen(endsAt: number, now: number, timeZone: string): string {
  const day = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(endsAt).replace(" ", "").toLowerCase();
  const which = day(endsAt) === day(now) ? "today" : day(endsAt) === day(now + DAY) ? "tomorrow" : "soon";
  return which === "soon" ? "soon" : `${which} at ${time}`;
}

/** The quiet line on My day and the Connections note. */
export function endingLine(endsAt: number, now: number, timeZone: string): string {
  return `Google sign-in ends ${endsWhen(endsAt, now, timeZone)}`;
}

/** Settings → Connections: the Google sign-in's age and what to expect, in one line. */
export function signInNote(connectedAt: number | null, now: number, published: boolean, timeZone: string): { text: string; ending: boolean } {
  if (published) return { text: "GOOGLE_OAUTH_PUBLISHED is set: this app's sign-in doesn't end after 7 days.", ending: false };
  if (connectedAt === null) return { text: "Signed in before the dashboard kept the date. Reconnect once to see when a Testing-mode sign-in ends.", ending: false };
  const age = signInAge(connectedAt, now);
  const since = `Signed in ${daysAgo(connectedAt, now)}.`;
  if (age.state === "ending") return { text: `${since} ${endingLine(age.endsAt, now, timeZone)} if your Google app is in Testing.`, ending: true };
  if (age.state === "fine" && age.endsAt) return { text: `${since} If your Google app is in Testing, Google ends it after 7 days (${endsIn(age.endsAt, now)}).`, ending: false };
  return { text: `${since} Still working past 7 days, so the app isn't in Testing.`, ending: false };
}

function daysAgo(at: number, now: number): string {
  const days = Math.floor((now - at) / DAY);
  if (days < 1) return "today";
  return days === 1 ? "yesterday" : `${days} days ago`;
}

function endsIn(endsAt: number, now: number): string {
  const days = Math.ceil((endsAt - now) / DAY);
  return days <= 1 ? "within a day" : `in ${days} days`;
}
