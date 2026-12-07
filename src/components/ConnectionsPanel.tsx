"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Connection, ConnectionKey, ConnectionsView } from "@/lib/connections";
import { writePrefs } from "@/lib/prefs-cookie";
import type { Theme } from "@/lib/settings";
import { Popover } from "./Popover";

const STATE_TEXT: Record<Connection["state"], string> = {
  working: "Working",
  ready: "Ready",
  problem: "Problem",
  off: "Off",
  missing: "Not set up",
};

const HEALTH_TEXT = { ok: "All connections working", warn: "A connection has a problem", bad: "A connection needs signing in again" } as const;

/**
 * The Connections window, opened from the footer: each service the page reads and how this load
 * went, a switch to stop reading one in this browser, the dashboard's MCP server and when Claude
 * last used it, and which version is running. The dot on the button sums it up.
 */
export function ConnectionsPanel({ view, off, shownTheme }: { view: ConnectionsView; off: ConnectionKey[]; shownTheme: Theme }) {
  const router = useRouter();
  const btnRef = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  // Flipped at once; the refresh that follows brings the real state.
  const [pending, setPending] = useState<ConnectionKey[] | null>(null);
  const [chatNote, setChatNote] = useState<string | null>(null);
  const shownOff = pending ?? off;

  const toggle = () => setAnchor((a) => (a ? null : (btnRef.current?.getBoundingClientRect() ?? null)));

  const flip = (key: ConnectionKey) => {
    const next = shownOff.includes(key) ? shownOff.filter((k) => k !== key) : [...shownOff, key];
    setPending(next);
    writePrefs({ off: next });
    router.refresh();
  };

  /** Signs Claude chat out: its tokens stop working at once. Connecting again needs another Allow. */
  const disconnect = async () => {
    setChatNote("Disconnecting…");
    try {
      const res = await fetch("/api/mcp/oauth/revoke", { method: "POST" });
      setChatNote(res.ok ? "Disconnected. Claude chat needs a new Allow to connect again." : "Couldn't disconnect; try again.");
      if (res.ok) router.refresh();
    } catch {
      setChatNote("Couldn't disconnect; try again.");
    }
  };

  const { version, mcp, storage } = view;
  const configured = view.list.filter((c) => c.state !== "missing");
  const missing = view.list.filter((c) => c.state === "missing");

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`conn__trigger conn__trigger--${view.health}`}
        aria-expanded={anchor != null}
        aria-label={`Connections: ${HEALTH_TEXT[view.health]}`}
        title={HEALTH_TEXT[view.health]}
        onClick={toggle}
      >
        <i aria-hidden="true" />
        Connections
      </button>

      {anchor ? (
        <Popover anchor={anchor} theme={shownTheme} onClose={() => setAnchor(null)} className="settings conn" ariaLabel="Connections">
          <div className="conn__head">
            <strong>Connections</strong>
            <span className="conn__version">
              {version.commit ? (
                <>
                  Running{" "}
                  {version.url ? (
                    <a href={version.url} target="_blank" rel="noreferrer">
                      {version.commit}
                    </a>
                  ) : (
                    version.commit
                  )}{" "}
                  · {version.env}
                  {version.message ? <span className="conn__msg"> · {version.message}</span> : null}
                </>
              ) : (
                "Running locally"
              )}
            </span>
          </div>

          <ul className="conn__list" aria-label="What this page reads">
            {configured.map((c) => {
              const isOff = shownOff.includes(c.key);
              const state: Connection["state"] = isOff ? "off" : c.state === "off" ? "working" : c.state;
              return (
                <li key={c.key} className={`conn__row conn__row--${state}`}>
                  <div className="conn__info">
                    <span className="conn__name">
                      <i className="conn__dot" aria-hidden="true" />
                      {c.name}
                      <span className="conn__state">{state === c.state || isOff ? STATE_TEXT[state] : "Refreshing…"}</span>
                    </span>
                    <span className="conn__does">{state === "problem" ? c.detail : c.does}</span>
                    {state === "problem" && c.fix ? (
                      <span className="conn__fix">
                        {c.fix.href ? (
                          <a href={c.fix.href} target={c.fix.href.startsWith("/") ? undefined : "_blank"} rel="noreferrer">
                            {c.fix.text}
                          </a>
                        ) : (
                          c.fix.text
                        )}
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={!isOff}
                    aria-label={`Read ${c.name} on this page`}
                    className={`conn__switch${isOff ? "" : " is-on"}`}
                    onClick={() => flip(c.key)}
                  >
                    <i aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
          {missing.length ? <p className="settings__hint">Not set up here: {missing.map((c) => c.name).join(", ")}.</p> : null}
          <p className="settings__hint">A switch turns a source off in this browser only: no reads, no errors. Nothing changes in the service or its keys.</p>

          <div className="conn__extra">
            <div className={`conn__line conn__line--${mcp.state}`}>
              <span className="conn__name">
                <i className="conn__dot" aria-hidden="true" />
                {mcp.chat ? "Claude Code" : "Dashboard MCP"}
              </span>
              <span className="conn__does">{mcp.detail}</span>
            </div>
            {mcp.chat ? (
              <div className={`conn__line conn__line--${mcp.chat.state === "connected" ? "on" : "off"}`}>
                <span className="conn__name">
                  <i className="conn__dot" aria-hidden="true" />
                  Claude chat
                </span>
                <span className="conn__does" role="status">
                  {chatNote ?? mcp.chat.detail}
                </span>
                {mcp.chat.state === "connected" && !chatNote ? (
                  <button type="button" className="conn__disconnect" onClick={disconnect}>
                    Disconnect
                  </button>
                ) : null}
              </div>
            ) : null}
            <div className={`conn__line conn__line--${storage.problem ? "problem" : "on"}`}>
              <span className="conn__name">
                <i className="conn__dot" aria-hidden="true" />
                Storage
              </span>
              <span className="conn__does">{storage.problem ?? (storage.kind === "redis" ? "Redis, shared by every device" : "Local file (.data/), this machine only")}</span>
            </div>
          </div>
        </Popover>
      ) : null}
    </>
  );
}
