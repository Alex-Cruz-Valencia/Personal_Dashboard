/**
 * This app never sends email and never deletes it. It can read mail, label or
 * archive it, and save a DRAFT; sending is always the person's own click in
 * Gmail, and an unimportant email is archived, never trashed.
 *
 * Google's `gmail.modify` scope technically allows sending, so the scope alone
 * can't enforce that. This is the code-level guarantee: every Google call goes
 * through `googleFetch`, which calls this first, so even a future bug can't
 * reach Gmail's send endpoints. `scripts/check-no-send.mjs` (run before every
 * build) also fails if code that could send is ever added.
 */
// Also matches the media-upload form (`/upload/gmail/v1/.../messages/send`).
const GMAIL_SEND = /^(\/upload)?\/gmail\/v1\/users\/[^/]+\/(messages|drafts)\/send\/?$/i;
// A batch request wraps other calls (a send among them) in its body, where the
// path check above can't see it. Nothing here batches, so refuse it outright.
const GOOGLE_BATCH = /^\/batch(\/|$)/i;

// Trash or delete a message or conversation (and the bulk forms). Archive takes
// an email off the list instead, so nothing here ever needs these.
const GMAIL_TRASH = /^\/gmail\/v1\/users\/[^/]+\/(messages|threads)\/([^/]+\/(trash|untrash)|batchDelete|batchTrash)\/?$/i;
const GMAIL_ITEM = /^\/gmail\/v1\/users\/[^/]+\/(messages|threads)\/[^/]+\/?$/i;

/** The decoded path of a Google API URL, "" for anything else, null for one that won't decode. */
function googlePath(input: string | URL): string | null {
  let url: URL;
  try {
    url = new URL(String(input));
  } catch {
    return "";
  }
  if (!url.hostname.endsWith("googleapis.com")) return "";
  try {
    return decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
}

/**
 * True for a call that would trash or delete mail: the trash endpoints, the bulk forms, or a
 * DELETE on a message or conversation. Untrash is refused too: nothing is ever trashed here.
 */
export function isGmailDelete(input: string | URL, method = "GET"): boolean {
  const path = googlePath(input);
  if (path === null) return true;
  if (!path) return false;
  return GMAIL_TRASH.test(path) || (method.toUpperCase() === "DELETE" && GMAIL_ITEM.test(path));
}

export function isGmailSend(input: string | URL): boolean {
  let url: URL;
  try {
    url = new URL(String(input));
  } catch {
    return false;
  }
  if (!url.hostname.endsWith("googleapis.com")) return false;
  let path = url.pathname;
  try {
    path = decodeURIComponent(path); // "messages%2Fsend" is still a send
  } catch {
    return true; // a path that won't decode is not one this app builds
  }
  return GMAIL_SEND.test(path) || GOOGLE_BATCH.test(path);
}

export function assertNoSend(input: string | URL, method?: string): void {
  if (isGmailSend(input)) {
    throw new Error("Sending email is disabled in this app. Save a draft and send it from Gmail.");
  }
  if (isGmailDelete(input, method)) {
    throw new Error("Deleting email is disabled in this app. Archive it instead.");
  }
}
