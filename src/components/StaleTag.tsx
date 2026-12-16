import { asOfText } from "@/lib/last-good";
import type { SliceSource } from "@/lib/types";

/**
 * A small marker for a card whose live source is configured but failing (the card
 * says why). Renders nothing for `live` (working) or `off` (nothing configured,
 * so the demo's sample data is expected).
 *
 * With `reconnect`, the failure is a dead Google connection rather than an
 * outage, so the marker becomes a link that starts the consent flow again.
 *
 * With `asOf` (the card shows its last good read), it says when that read was: "As of 9:12am".
 */
export function StaleTag({ source, reconnect, asOf, timezone, use24 = false }: { source: SliceSource; reconnect?: boolean; asOf?: number | null; timezone?: string; use24?: boolean }) {
  if (source !== "mock") return null;
  if (asOf && timezone) {
    const when = asOfText(asOf, timezone, use24);
    return (
      <>
        <span
          className="stale-tag stale-tag--asof"
          title={`${when}. The latest read failed, so this is what it said then. The notice at the top says why.`}
        >
          {when}
        </span>
        {reconnect ? (
          <a className="stale-tag stale-tag--link" href="/api/auth/google" title="Google sign-in expired. Reconnect to load your data.">
            Reconnect Google
          </a>
        ) : null}
      </>
    );
  }
  if (reconnect) {
    return (
      <a
        className="stale-tag stale-tag--link"
        href="/api/auth/google"
        title="Google sign-in expired. Reconnect to load your data."
      >
        Reconnect Google
      </a>
    );
  }
  return (
    <span
      className="stale-tag"
      title="This card's data couldn't load. The notice at the top says why."
    >
      Not loading
    </span>
  );
}
