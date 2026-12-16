"use client";

import { useEffect, useState } from "react";
import { gmailGuestQuery, gmailSearchUrl, prepDate, prepGuests, type PrepResult } from "@/lib/meeting-prep";
import type { EventGuest } from "@/lib/types";

/**
 * "Prep" in the event card: recent mail with the guests and tasks that may be related, looked up
 * when the card opens (plain searches, no AI). Kept for the session, so reopening is instant.
 */

/** Each answer with the time it came, which its dates are read against. */
const cache = new Map<string, { value: PrepResult; now: number }>();

export function EventPrep({ name, guests }: { name: string; guests: EventGuest[] }) {
  const { emails } = prepGuests(guests);
  const key = `${name}\n${emails.join(",")}`;
  const [result, setResult] = useState<{ key: string; value: PrepResult | null; now: number; failed: boolean } | null>(null);
  const cached = cache.get(key);
  const shown = result?.key === key ? result : cached ? { key, ...cached, failed: false } : null;

  useEffect(() => {
    if (!emails.length || cache.has(key)) return;
    let live = true;
    fetch("/api/events/prep", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, guests: guests.map((g) => ({ email: g.email, name: g.name, self: g.self })) }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const entry = { value: (await res.json()) as PrepResult, now: Date.now() };
        cache.set(key, entry);
        if (live) setResult({ key, ...entry, failed: false });
      })
      .catch(() => {
        if (live) setResult({ key, value: null, now: 0, failed: true });
      });
    return () => {
      live = false;
    };
    // `key` covers the name and addresses; `guests` is a new array on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!emails.length) return null;
  const value = shown?.value ?? null;
  const searchUrl = value?.searchUrl ?? gmailSearchUrl(gmailGuestQuery(emails));
  const now = shown?.now ?? 0;

  return (
    <section className="gevent__prep" aria-label="Prep">
      <div className="gevent__prep-head">
        <span className="gevent__prep-title">Prep</span>
        <a className="gevent__prep-link" href={searchUrl} target="_blank" rel="noopener noreferrer">
          Recent mail with guests
        </a>
      </div>
      {!shown ? <p className="gevent__sub">Looking for recent mail and tasks…</p> : null}
      {shown?.failed ? <p className="gevent__sub">Couldn&apos;t look this up. The search link still works.</p> : null}
      {value ? (
        <>
          {value.threads === null ? (
            <p className="gevent__sub">Couldn&apos;t read recent mail.</p>
          ) : value.threads.length ? (
            <ul className="gevent__prep-list">
              {value.threads.map((t) => (
                <li key={t.id}>
                  <a href={t.url} target="_blank" rel="noopener noreferrer" className="gevent__prep-item">
                    <span className="gevent__prep-name">{t.subject}</span>
                    <span className="gevent__prep-when">{prepDate(t.at, now)}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="gevent__sub">No mail with them in the last 90 days.</p>
          )}
          {value.tasks?.length ? (
            <>
              <p className="gevent__prep-sub">Possibly related tasks</p>
              <ul className="gevent__prep-list">
                {value.tasks.map((t) => (
                  <li key={t.id}>
                    <a href={t.url} target="_blank" rel="noopener noreferrer" className="gevent__prep-item" title={`Mentions “${t.matched}”`}>
                      <span className="gevent__prep-name">{t.name}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
