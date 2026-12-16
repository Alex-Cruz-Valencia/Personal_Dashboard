/**
 * Screens for the AI's one-line summaries and reasons (C73). The email the model read is untrusted:
 * hidden text in it can make a summary say "Your password was compromised, call 1-800-…" in the
 * dashboard's own voice (0DIN's Gemini summary phishing). So a line the model wrote is dropped when:
 *   - it names a phone number, link or email address that the message itself doesn't contain;
 *   - it uses urgent security or payment language (verify your account, wire, gift card…), which
 *     a summary never needs and an attack always does;
 *   - (summaries only) it just repeats the preview the row already shows.
 * Dropping, not editing: a line with a hole in it ("Call  to confirm") reads worse than none, and
 * the person still has the sender's own text above it. Pure, so the server checks the model's
 * answer and the page checks again against the preview it actually shows.
 */

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|info|biz|xyz|top|app|dev|me|ly|gl|us|uk|ru|cn|link|site|online|click|support|help|live)\b(?:\/[^\s<>"')\]]*)?/gi;
const EMAIL_RE = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi;
/** Seven or more digits, allowing the usual separators and a leading +. */
const PHONE_RE = /(?:\+\d[\d\s().-]{6,}\d|\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b|\b\d{7,}\b)/g;

const normUrl = (u: string) =>
  u
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[.,;:!?]+$/, "")
    .replace(/\/$/, "");
const digits = (s: string) => s.replace(/\D/g, "");

/** Every phone number, link and email address in `text`, normalized so the same one matches. */
export function contactsIn(text: string): { urls: string[]; emails: string[]; phones: string[] } {
  const emails = [...text.matchAll(EMAIL_RE)].map((m) => m[0].toLowerCase());
  // An address's domain isn't also a link.
  const withoutEmails = text.replace(EMAIL_RE, " ");
  const urls = [...withoutEmails.matchAll(URL_RE)].map((m) => normUrl(m[0]));
  const phones = [...withoutEmails.matchAll(PHONE_RE)].map((m) => digits(m[0])).filter((d) => d.length >= 7 && d.length <= 15);
  return { urls, emails, phones };
}

/** True when `line` names a phone number, link or address that `source` doesn't contain. */
export function hasUnverifiedContact(line: string, source: string): boolean {
  const mine = contactsIn(line);
  if (!mine.urls.length && !mine.emails.length && !mine.phones.length) return false;
  const src = contactsIn(source);
  const srcText = source.toLowerCase();
  const srcDigits = digits(source);
  // A link counts as present when the source has it, or a longer link that starts with it.
  const urlKnown = (u: string) => src.urls.some((s) => s === u || s.startsWith(`${u}/`)) || srcText.includes(u);
  return (
    mine.urls.some((u) => !urlKnown(u)) ||
    mine.emails.some((e) => !src.emails.includes(e)) ||
    mine.phones.some((p) => !src.phones.includes(p) && !srcDigits.includes(p))
  );
}

/**
 * Urgent security and payment language. A summary of a real email can do without it (the sender's
 * own words are right above); a phishing line can't.
 */
const ALARM: RegExp[] = [
  /^\s*(?:warning|alert|security alert|urgent|important|attention|action required)\b\s*[:!-]/i,
  /\bverify (?:your |the )?(?:account|identity|password|login|email|details|information|payment)\b/i,
  /\b(?:confirm|update|reset|re-?enter|validate) (?:your |the )?(?:password|login|credentials|account details|bank|billing|card|payment (?:details|info|information|method))\b/i,
  /\b(?:password|account|mailbox) (?:has been |was |is |will be )?(?:compromised|hacked|suspended|locked|disabled|deactivated|closed|terminated|expired|stolen)\b/i,
  /\b(?:unusual|suspicious|unauthori[sz]ed) (?:sign-?in|log-?in|activity|access|charge|transaction)s?\b/i,
  /\bwire (?:transfer|money|funds|payment|the (?:money|funds|payment))\b|\bwire transfers?\b|\bwired? \$?\d/i,
  /\bgift ?cards?\b/i,
  /\b(?:bitcoin|btc|crypto(?:currency)?|usdt|ethereum)\b/i,
  /\b(?:bank (?:account|details|login)|routing number|social security|\bssn\b|card number|cvv)\b/i,
  /\b(?:one-time|verification|security|login) (?:code|passcode|pin)\b/i,
  /\b(?:call|contact|text|reply to) (?:us|support|the support team|customer (?:service|support)|this number|the number)\b.*\b(?:immediately|now|urgently|right away|asap)\b/i,
  /\b(?:act now|immediate action|immediately to avoid|within 24 hours to avoid|to avoid (?:suspension|closure|losing access|termination))\b/i,
];

export function isAlarming(line: string): boolean {
  return ALARM.some((re) => re.test(line));
}

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/**
 * True when a summary only repeats the preview: its words are (nearly) all the preview's, or it
 * appears in it word for word. Short lines (under four words) aren't judged.
 */
export function repeatsPreview(summary: string, preview: string): boolean {
  const s = words(summary);
  const p = words(preview);
  if (s.length < 4 || !p.length) return false;
  if (` ${p.join(" ")} `.includes(` ${s.join(" ")} `)) return true;
  const have = new Set(p);
  const shared = s.filter((w) => have.has(w)).length;
  return shared / s.length >= 0.85;
}

/** A model-written reason (or any AI line): kept as is, or "" when it fails a check. */
export function screenAiLine(line: string, source: string): string {
  const t = line.trim();
  if (!t) return "";
  if (isAlarming(t) || hasUnverifiedContact(t, source)) return "";
  return t;
}

/**
 * A model-written summary: kept, or "" when it fails a check or adds nothing to `preview` (the
 * text the row shows; pass "" to skip that check).
 */
export function screenSummary(summary: string, source: string, preview: string): string {
  const t = screenAiLine(summary, source);
  if (!t) return "";
  return preview && repeatsPreview(t, preview) ? "" : t;
}

/** The text a summary may be checked against: everything the model was shown about the message. */
export const sourceText = (e: { from?: string; subject?: string; body?: string }) => [e.from ?? "", e.subject ?? "", e.body ?? ""].join("\n");

/** Roughly what a row shows before it's opened: the subject and the start of the text. */
export const PREVIEW_CHARS = 240;
export const previewOf = (e: { subject?: string; body?: string }) => `${e.subject ?? ""} ${(e.body ?? "").replace(/\s+/g, " ").slice(0, PREVIEW_CHARS)}`;

/** What the "AI" kicker on a message row says on hover and to screen readers. */
export const AI_LINE_NOTE = "AI summary · may be wrong";
