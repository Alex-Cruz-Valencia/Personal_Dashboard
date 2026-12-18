"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { AdvancedSettings } from "@/lib/settings-connections";
import { ConfirmDialog } from "../ConfirmDialog";
import { BackupRow } from "./BackupRow";

/** Settings → About & advanced: the running version, where the dashboard keeps its state, and Claude's MCP access. */
export function AdvancedSection({ data }: { data: AdvancedSettings }) {
  const router = useRouter();
  const [chatNote, setChatNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { version, mcp, storage } = data;

  /** Signs Claude chat out: its tokens stop working at once. Connecting again needs another Allow. */
  const disconnect = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/mcp/oauth/revoke", { method: "POST" });
      if (!res.ok) throw new Error();
      setConfirming(false);
      setChatNote("Disconnected. Claude chat needs a new Allow to connect again.");
      router.refresh();
    } catch {
      setError("Couldn't disconnect; try again.");
    }
    setBusy(false);
  };

  return (
    <div className="setp__rows">
      <Line title="Version" state="on">
        {version.app ? <>v{version.app} · </> : null}
        {version.commit ? (
          <>
            {version.url ? (
              <a href={version.url} target="_blank" rel="noreferrer">
                <code>{version.commit}</code>
              </a>
            ) : (
              <code>{version.commit}</code>
            )}{" "}
            · {version.env}
            {version.message ? <> · {version.message}</> : null}
          </>
        ) : (
          "Running locally"
        )}
      </Line>
      <Line title="Storage" state={storage.problem ? "problem" : "on"}>
        {storage.problem ?? (storage.kind === "redis" ? "Redis, shared by every device" : "A local file (.data/), this machine only")}
      </Line>
      <Line title={mcp.chat ? "Claude Code (MCP)" : "Dashboard MCP"} state={mcp.state}>
        {mcp.detail}
      </Line>
      {mcp.chat ? (
        <Line title="Claude chat" state={mcp.chat.state === "connected" ? "on" : "off"}>
          <span role="status">{chatNote ?? mcp.chat.detail}</span>
          {mcp.chat.state === "connected" && !chatNote ? (
            <>
              {" "}
              <button type="button" className="rq__btn rq__btn--danger" onClick={() => { setError(null); setConfirming(true); }}>
                Disconnect
              </button>
              {confirming ? (
                <ConfirmDialog
                  title="Disconnect Claude chat?"
                  confirmLabel="Disconnect"
                  busyLabel="Disconnecting…"
                  busy={busy}
                  error={error}
                  onConfirm={disconnect}
                  onCancel={() => setConfirming(false)}
                >
                  <p>Claude chat loses access to the dashboard at once. Connecting it again needs a new Allow from this deployment.</p>
                </ConfirmDialog>
              ) : null}
            </>
          ) : null}
        </Line>
      ) : null}
      {data.login !== "off" ? (
        <Line title="Sign-in" state="on">
          {data.login === "password" ? (
            <>
              This dashboard&rsquo;s own login is on; this browser stays signed in for 30 days.{" "}
              <button type="submit" form="signout" className="rq__btn">
                Sign out
              </button>
            </>
          ) : (
            "The sign-in proxy in front of this dashboard lets you in."
          )}
        </Line>
      ) : null}
      {data.login === "password" ? <form id="signout" method="post" action="/api/login/logout" hidden /> : null}
      <BackupRow />
      <p className="setp__hint">Settings follow you: a change here shows on your other devices at their next refresh. Privacy mode and the column split stay on the device you set them on. A link with a setting in it (like <code>?theme=dark</code>) wins while you&rsquo;re on it.</p>
    </div>
  );
}

function Line({ title, state, children }: { title: string; state: string; children: ReactNode }) {
  return (
    <div className={`setp__row conn__line--${state}`}>
      <div className="setp__text">
        <div className="setp__label">
          <i className="conn__dot" aria-hidden="true" />
          {title}
        </div>
        <p className="setp__desc">{children}</p>
      </div>
    </div>
  );
}
