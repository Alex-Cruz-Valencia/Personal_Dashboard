"use client";

/**
 * The whole message, opened in place under its Messages row: the second level of the card.
 * Email reads like Gmail (subject, sender with address, to/cc, time, the body, attachments,
 * earlier mail in the conversation folded to a line, quoted history behind "···"); Slack reads
 * like Slack (name, time, text, files, the thread or the DM's last few messages, the row's own
 * message highlighted). Loaded once per row on first open from `/api/messages/full` and kept
 * for the page's life. Everything renders as text: a link is an `<a>` built from an http(s)
 * address in the text, never markup from the message.
 */

import { useRefreshHold } from "./useRefreshHold";
import { useEffect, useState } from "react";
import { fileSize, linkify, previewFull, type Attachment, type FullItem, type FullMessage } from "@/lib/full-message";
import type { Message } from "@/lib/messages";

type Loaded = { full: FullMessage } | { error: string };

const loaded = new Map<string, Loaded>();

async function load(m: Message): Promise<Loaded> {
  const q = new URLSearchParams({ channel: m.channel, id: m.sourceId });
  const thread = m.channel === "slack" ? m.threadTs : m.threadId;
  if (thread) q.set("thread", thread);
  try {
    const res = await fetch(`/api/messages/full?${q}`, { cache: "no-store" });
    const body = (await res.json().catch(() => ({}))) as FullMessage & { error?: string };
    if (!res.ok || !Array.isArray(body.items)) return { error: body.error || `Couldn't load the message (${res.status}).` };
    return { full: body };
  } catch {
    return { error: "Couldn't reach the dashboard. Check the connection and try again." };
  }
}

function useFull(m: Message): Loaded | null {
  const [state, setState] = useState<Loaded | null>(() =>
    m.preview ? { full: previewFull(m.channel, m.sourceId, m.from, m.where, m.text) } : (loaded.get(m.key) ?? null),
  );
  useEffect(() => {
    if (state) return;
    let live = true;
    load(m).then((r) => {
      // Errors aren't kept: opening the row again tries again.
      if ("full" in r) loaded.set(m.key, r);
      if (live) setState(r);
    });
    return () => {
      live = false;
    };
  }, [m, state]);
  return state;
}

/** "Tue, Dec 2, 9:14 AM", plus "(2 days ago)" style age in Gmail's way. */
function when(iso: string, long: boolean): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const today = new Date().toDateString() === d.toDateString();
  if (!long && today) return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toLocaleString([], {
    ...(today ? {} : { weekday: "short", month: "short", day: "numeric" }),
    ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}),
    hour: "numeric",
    minute: "2-digit",
  });
}

function Text({ text }: { text: string }) {
  return (
    <>
      {linkify(text).map((s, i) =>
        "href" in s ? (
          <a key={i} href={s.href} target="_blank" rel="noreferrer noopener nofollow">
            {s.text}
          </a>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

const initial = (name: string) => (name.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase();
const ext = (a: Attachment) => (/\.([a-z0-9]{1,5})$/i.exec(a.name)?.[1] ?? a.type?.split("/")[1]?.slice(0, 4) ?? "file").toUpperCase();

function Files({ files }: { files: Attachment[] }) {
  if (!files.length) return null;
  return (
    <ul className="mfull__files" aria-label={`${files.length} attachment${files.length > 1 ? "s" : ""}`}>
      {files.map((f, i) => {
        const inner = (
          <>
            <span className="mfull__file-ext" aria-hidden="true">
              {ext(f)}
            </span>
            <span className="mfull__file-name">{f.name}</span>
            {f.size ? <span className="mfull__file-size">{fileSize(f.size)}</span> : null}
          </>
        );
        return (
          <li key={`${f.name}-${i}`} className="mfull__file">
            {f.url ? (
              <a href={f.url} target="_blank" rel="noreferrer noopener">
                {inner}
              </a>
            ) : (
              inner
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** One email in the conversation; earlier ones fold to a line until clicked, as in Gmail. */
function MailMsg({ item, folded, onUnfold }: { item: FullItem; folded: boolean; onUnfold: () => void }) {
  const head = (
    <>
      <span className="mfull__avatar" aria-hidden="true">
        {initial(item.from)}
      </span>
      <span className="mfull__who">
        <span className="mfull__name">{item.mine ? "me" : item.from}</span>
        {!folded && item.fromAddress && item.fromAddress !== item.from ? <span className="mfull__addr">&lt;{item.fromAddress}&gt;</span> : null}
        {folded ? <span className="mfull__snip">{item.body.replace(/\s+/g, " ").slice(0, 140)}</span> : null}
      </span>
      <time className="mfull__time" dateTime={item.at || undefined}>
        {when(item.at, !folded)}
      </time>
    </>
  );
  if (folded) {
    return (
      <li className="mfull__msg mfull__msg--folded">
        <button type="button" className="mfull__head mfull__head--btn" onClick={onUnfold} aria-label={`Show message from ${item.from}`}>
          {head}
        </button>
      </li>
    );
  }
  return (
    <li className={`mfull__msg${item.focus ? " mfull__msg--focus" : ""}`}>
      <div className="mfull__head">{head}</div>
      {item.to || item.cc ? (
        <p className="mfull__to">
          {item.to ? <>to {item.to}</> : null}
          {item.cc ? <> · cc {item.cc}</> : null}
        </p>
      ) : null}
      <div className="mfull__body">{item.body ? <Text text={item.body} /> : <span className="mfull__empty">(no text)</span>}</div>
      {item.quoted ? (
        <details className="mfull__quoted">
          <summary aria-label="Show quoted text">···</summary>
          <div className="mfull__body mfull__body--quoted">
            <Text text={item.quoted} />
          </div>
        </details>
      ) : null}
      <Files files={item.attachments} />
    </li>
  );
}

function Mail({ full, url }: { full: FullMessage; url?: string }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const last = full.items[full.items.length - 1]?.id;
  return (
    <>
      <h3 className="mfull__subject">{full.subject}</h3>
      {full.more ? (
        <p className="mfull__more">
          {full.more} earlier message{full.more > 1 ? "s" : ""} in this conversation
          {url ? (
            <>
              {" · "}
              <a href={url} target="_blank" rel="noreferrer">
                Open in Gmail
              </a>
            </>
          ) : null}
        </p>
      ) : null}
      <ol className="mfull__list">
        {full.items.map((it) => (
          <MailMsg
            key={it.id}
            item={it}
            folded={!it.focus && it.id !== last && !open.has(it.id)}
            onUnfold={() => setOpen((s) => new Set(s).add(it.id))}
          />
        ))}
      </ol>
    </>
  );
}

function Slack({ full, url }: { full: FullMessage; url?: string }) {
  return (
    <>
      {full.more ? (
        <p className="mfull__more">
          {full.more} more in this thread
          {url ? (
            <>
              {" · "}
              <a href={url} target="_blank" rel="noreferrer">
                Open in Slack
              </a>
            </>
          ) : null}
        </p>
      ) : null}
      <ol className="mfull__list">
        {full.items.map((it) => (
          <li key={it.id} className={`mfull__smsg${it.focus ? " mfull__smsg--focus" : ""}`}>
            <span className="mfull__avatar mfull__avatar--square" aria-hidden="true">
              {initial(it.from)}
            </span>
            <div className="mfull__scontent">
              <div className="mfull__shead">
                <span className="mfull__name">{it.from}</span>
                <time className="mfull__time" dateTime={it.at || undefined}>
                  {when(it.at, false)}
                </time>
              </div>
              {it.body ? (
                <div className="mfull__body">
                  <Text text={it.body} />
                </div>
              ) : null}
              <Files files={it.attachments} />
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

/** The opened message. `url` opens it in its own app; `actions` are the row's own buttons again at the end. */
export function MessageFull({ m, url, actions }: { m: Message; url?: string; actions: React.ReactNode }) {
  const state = useFull(m);
  // Reading a whole message: the list around it doesn't refresh until it's closed.
  useRefreshHold("message");
  return (
    <div className={`mfull mfull--${m.channel === "slack" ? "slack" : "mail"}`} aria-live="polite" aria-busy={!state}>
      {!state ? (
        <p className="mfull__loading">Loading the full message…</p>
      ) : "error" in state ? (
        <p className="msgs__err" role="alert">
          {state.error}
        </p>
      ) : state.full.kind === "mail" ? (
        <Mail full={state.full} url={url} />
      ) : (
        <Slack full={state.full} url={url} />
      )}
      <div className="mfull__acts">{actions}</div>
    </div>
  );
}
