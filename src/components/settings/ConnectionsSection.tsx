"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { helpFromParam, setupLink } from "@/lib/google/sign-in-help";
import { envTemplate, GROUPS, rowsIn, testable, type RowState, type SetupKind, type SourceRow } from "@/lib/connection-rows";
import type { ConnectionKey } from "@/lib/connections";
import { writePrefs } from "@/lib/prefs-cookie";
import type { ConnectionsSettings, KeysView } from "@/lib/settings-connections";
import { blockedText, mayConnect, SETUP_LOCK_DOWN } from "@/lib/protection";
import { isKeyVar, type KeyVar } from "@/lib/keys/fields";
import { KeyForm } from "./KeyForm";
import { firstRunProgress, showFirstRun, SETUP_GUIDE, type FirstRunStep } from "@/lib/first-run";
import { ConfirmDialog } from "../ConfirmDialog";

const STATE_TEXT: Record<RowState, string> = {
  working: "Working",
  ready: "Ready",
  signin: "Not connected",
  problem: "Needs attention",
  off: "Off",
  missing: "Not set up",
  demo: "Sample",
};

/** The `?google=` the sign-in and disconnect leave behind, in words: an error names its exact fix. */
function googleNote(raw: string | null): { text: string; guide?: string } | null {
  if (!raw) return null;
  if (raw === "connected") return { text: "Google is connected. Calendar and Gmail load on My day." };
  if (raw === "unprotected") return null; // the protection banner says why
  if (raw === "disconnected") return { text: "Google is disconnected. Calendar and Gmail stay off until you connect again." };
  const help = helpFromParam(raw);
  return help ? { text: `Google didn't connect: ${help.reason}. ${help.fix}`, guide: help.guide } : null;
}

/**
 * Settings → Connections: every source in groups, its status and last read, what it powers, the
 * per-browser switch, and how to connect it. Google signs in and out here; FatSecret links to its
 * own connect page; the rest are set with environment variables, listed by name only.
 */
export function ConnectionsSection({ data, off, googleParam, returnTo }: { data: ConnectionsSettings; off: ConnectionKey[]; googleParam: string | null; returnTo: string }) {
  const router = useRouter();
  // Flipped at once; the refresh that follows brings the real state.
  const [pending, setPending] = useState<ConnectionKey[] | null>(null);
  const shownOff = pending ?? off;

  const flip = (key: ConnectionKey) => {
    const next = shownOff.includes(key) ? shownOff.filter((k) => k !== key) : [...shownOff, key];
    setPending(next);
    writePrefs({ off: next });
    router.refresh();
  };

  const note = googleNote(googleParam);

  return (
    <div className="setp__groups">
      {data.demo ? (
        <p className="setp__banner" role="note">
          {data.keys.enabled
            ? "Nothing is connected yet, so everything you see is sample data. Enter a key below to connect a source."
            : "This deployment runs in demo mode: everything you see is sample data and nothing can be connected here."}
        </p>
      ) : null}
      {showFirstRun(data.firstRun) && !(data.demo && !data.keys.enabled) ? <FirstRun steps={data.firstRun} /> : null}
      {note ? (
        <p className="setp__banner" role="status">
          {note.text}
          {note.guide ? (
            <>
              {" "}
              <a href={note.guide} target="_blank" rel="noreferrer">
                Setup guide
              </a>
            </>
          ) : null}
        </p>
      ) : null}
      <ProtectionNote protection={data.protection} returnTo={returnTo} />
      {GROUPS.map((g) => {
        const rows = rowsIn(data.rows, g.id);
        if (!rows.length) return null;
        return (
          <section key={g.id} className="setp__group" aria-labelledby={`grp-${g.id}`}>
            <div className="setp__group-head">
              <div>
                <h3 id={`grp-${g.id}`}>{g.title}</h3>
                {g.blurb ? <p className="setp__desc">{g.blurb}</p> : null}
                {g.id === "google" && data.googleSignIn ? (
                  <p className={`setp__desc${data.googleSignIn.ending ? " setp__signin--ending" : ""}`}>
                    {data.googleSignIn.text}{" "}
                    <a href={setupLink("expiry")} target="_blank" rel="noreferrer">
                      {data.googleSignIn.ending ? "Reconnect now, or stop it ending weekly" : "Why?"}
                    </a>
                  </p>
                ) : null}
              </div>
              {g.id === "google" ? <GoogleAccount state={data.google} returnTo={returnTo} blocked={data.protection ? !mayConnect(data.protection) : false} /> : null}
            </div>
            <ul className="setp__conns">
              {rows.map((r) => (
                <ConnRow key={r.id} row={r} keys={data.keys} isOff={r.switchable && shownOff.includes(r.id as ConnectionKey)} onFlip={flip} canTest={!data.demo} />
              ))}
            </ul>
          </section>
        );
      })}
      {!data.keys.enabled && data.keys.reason && !data.demo ? <p className="setp__hint">{data.keys.reason}</p> : null}
      <p className="setp__hint">
        A switch stops the dashboard from reading a source, on every device you use it on: no reads, no errors. Nothing changes in the service or its keys. Keys are never shown here, only whether each is set and where.
      </p>
    </div>
  );
}

function ConnRow({ row, keys, isOff, onFlip, canTest }: { row: SourceRow; keys: KeysView; isOff: boolean; onFlip: (key: ConnectionKey) => void; canTest: boolean }) {
  // A flipped switch shows its new state until the refresh lands.
  const state: RowState = isOff ? "off" : row.state === "off" ? "ready" : row.state;
  const changing = state !== row.state;
  return (
    <li className={`setp__conn conn__row--${state}`}>
      <div className="setp__conn-info">
        <span className="conn__name">
          <i className="conn__dot" aria-hidden="true" />
          {row.name}
          <span className="conn__state">{changing ? "Refreshing…" : STATE_TEXT[state]}</span>
        </span>
        <span className="conn__does">{row.does}</span>
        {state === "problem" || state === "signin" || state === "off" || (state === "missing" && !row.setup.vars.length) ? (
          <span className="conn__does setp__detail">{changing ? null : row.detail}</span>
        ) : null}
        {row.lastRead && !changing ? <span className="conn__does setp__when">{row.lastRead}</span> : null}
        {state === "ready" && !changing ? <span className="conn__does setp__when">{row.detail}</span> : null}
        {state === "problem" && row.fix ? (
          <span className="conn__fix">
            {row.fix.href ? (
              <a href={row.fix.href} target={row.fix.href.startsWith("/") ? undefined : "_blank"} rel="noreferrer">
                {row.fix.text}
              </a>
            ) : (
              row.fix.text
            )}
            {row.fix.guide ? (
              <>
                {" · "}
                <a href={row.fix.guide} target="_blank" rel="noreferrer">
                  Setup guide
                </a>
              </>
            ) : null}
          </span>
        ) : null}
        {canTest && !changing && testable({ state }) ? <TestButton row={row} /> : null}
        <Setup row={row} keys={keys} />
      </div>
      {row.switchable && row.state !== "missing" && row.state !== "signin" && row.state !== "demo" ? (
        <button
          type="button"
          role="switch"
          aria-checked={!isOff}
          aria-label={`Read ${row.name} on the dashboard`}
          className={`conn__switch${isOff ? "" : " is-on"}`}
          onClick={() => onFlip(row.id as ConnectionKey)}
        >
          <i aria-hidden="true" />
        </button>
      ) : null}
    </li>
  );
}

/**
 * "Test": one read-only call to this source now (`POST /api/connections/test`). The answer is in
 * words; the refresh that follows brings the row's new state and "last worked".
 */
function TestButton({ row }: { row: SourceRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setSaid(null);
    try {
      const res = await fetch("/api/connections/test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: row.id }) });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; detail?: string; error?: string };
      setSaid(res.ok ? (body.ok ? "Works: it answered just now." : `Didn't work: ${body.detail ?? "the read failed"}.`) : (body.error ?? "Couldn't run the test; try again."));
      router.refresh();
    } catch {
      setSaid("Couldn't run the test; try again.");
    }
    setBusy(false);
  };
  return (
    <div className="setp__inline">
      <button type="button" className="rq__btn" onClick={run} disabled={busy} aria-label={`Test ${row.name}`}>
        {busy ? "Testing…" : "Test"}
      </button>
      <span className="setp__hint" role="status">
        {said ?? ""}
      </span>
    </div>
  );
}

/** How to set it up, or what it's set with. */
function Setup({ row, keys }: { row: SourceRow; keys: KeysView }) {
  const setup: SetupKind = row.setup;
  // Keys that can be entered here (Todoist, Notion, Hevy, the AI model, Composio), when this deployment allows it.
  const keyVars = setup.kind === "env" && setup.vars.every(isKeyVar) ? (setup.vars as readonly KeyVar[]) : null;
  if (keyVars && keys.enabled && !keyVars.every((v) => keys.vars[v].from === "env")) {
    return <KeyForm name={row.name} vars={keyVars} keys={keys} open={row.state === "missing" || (row.state === "demo" && keyVars.some((v) => keys.vars[v].from === "none"))} />;
  }
  if (row.id === "fatsecret" && row.state !== "missing" && row.state !== "demo") {
    return (
      <span className="conn__fix">
        <a href="/health/connect/fatsecret">{row.state === "signin" ? "Connect your food diary" : "Manage the FatSecret connection"}</a>
      </span>
    );
  }
  if (row.state === "demo") return null;
  if (row.state === "missing") return <EnvSetup vars={setup.vars} then={setup.kind === "signin" ? `then ${setup.account === "google" ? "Connect Google above" : "connect your diary"}` : null} />;
  if (setup.kind === "env" && row.id !== "weather") {
    return <span className="conn__does setp__when">Set with {setup.vars.join(", ")}</span>;
  }
  return null;
}

function EnvSetup({ vars, then }: { vars: readonly string[]; then: string | null }) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(envTemplate(vars));
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  };
  return (
    <div className="setp__env">
      <span className="setp__env-title">Set up with environment variables{then ? `, ${then}` : ""}:</span>
      <code className="setp__env-vars">{vars.join("  ")}</code>
      <div className="setp__inline">
        <button type="button" className="rq__btn" onClick={copy}>
          Copy names
        </button>
        <span className="setp__hint" role="status">
          {copied === "yes" ? "Copied. Paste into .env.local (and your host's settings) and fill in the values." : copied === "no" ? "Couldn't copy; select the names above." : ""}
        </span>
      </div>
    </div>
  );
}

/**
 * Whether this hosted address is behind a sign-in (C55). Red when it isn't, or when the check couldn't
 * tell: Connect Google stays locked until it passes. A quiet line once it does.
 */
function ProtectionNote({ protection, returnTo }: { protection: ConnectionsSettings["protection"]; returnTo: string }) {
  if (!protection || protection.state === "local") return null;
  const recheck = `${returnTo}${returnTo.includes("?") ? "&" : "?"}protection=recheck`;
  const blocked = blockedText(protection);
  if (blocked) {
    return (
      <p className="setp__banner setp__banner--bad" role="alert">
        {blocked}{" "}
        <a href={SETUP_LOCK_DOWN} target="_blank" rel="noreferrer">
          How to lock it down
        </a>
        {" · "}
        <a href={recheck}>Check again</a>
      </p>
    );
  }
  if (protection.state === "override") {
    return (
      <p className="setp__banner setp__banner--bad" role="note">
        <code>DASHBOARD_ALLOW_PUBLIC</code> is on, so the protection check is skipped. Anyone who can reach this address may see your calendar and inbox.{" "}
        <a href={SETUP_LOCK_DOWN} target="_blank" rel="noreferrer">
          How to lock it down
        </a>
      </p>
    );
  }
  return (
    <p className="setp__hint">
      {protection.state === "login"
        ? protection.how === "password"
          ? "Protected: this dashboard's own login stands in front of every page."
          : "Protected: the sign-in proxy in front of this dashboard passes its header."
        : protection.state === "protected"
          ? `Protected: ${protection.urls.join(" and ")} asked for a sign-in when checked without one.`
          : null}
    </p>
  );
}

/** Connect / Reconnect / Disconnect for the Google account. Disconnect asks first: only a new sign-in undoes it. */
function GoogleAccount({ state, returnTo, blocked }: { state: ConnectionsSettings["google"]; returnTo: string; blocked: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state === "unavailable") return null;
  const connectHref = "/api/auth/google?return=settings";

  const disconnect = async () => {
    setBusy(true);
    setError(null);
    try {
      // The route answers with a redirect home; stay here instead.
      const res = await fetch("/api/auth/google/logout", { method: "POST", redirect: "manual" });
      if (res.type !== "opaqueredirect" && !res.ok) throw new Error();
      setConfirming(false);
      router.replace(returnTo.includes("?") ? `${returnTo}&google=disconnected` : `${returnTo}?google=disconnected`);
      router.refresh();
    } catch {
      setError("Couldn't disconnect; try again.");
    }
    setBusy(false);
  };

  return (
    <div className="setp__inline setp__account">
      {blocked && state !== "connected" ? (
        <span className="setp__hint">Locked until this address is behind a sign-in</span>
      ) : blocked ? (
        <button type="button" className="rq__btn rq__btn--danger" onClick={() => { setError(null); setConfirming(true); }}>
          Disconnect
        </button>
      ) : state === "connect" ? (
        <a className="rq__btn rq__btn--primary" href={connectHref}>
          Connect Google
        </a>
      ) : (
        <>
          <a className={`rq__btn${state === "reconnect" ? " rq__btn--primary" : ""}`} href={connectHref}>
            Reconnect
          </a>
          <button type="button" className="rq__btn rq__btn--danger" onClick={() => { setError(null); setConfirming(true); }}>
            Disconnect
          </button>
        </>
      )}
      {confirming ? (
        <ConfirmDialog
          title="Disconnect Google?"
          confirmLabel="Disconnect"
          busyLabel="Disconnecting…"
          busy={busy}
          error={error}
          onConfirm={disconnect}
          onCancel={() => setConfirming(false)}
        >
          <p>Calendar and Gmail stop loading on every device. Only signing in to Google again brings them back.</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

/** "Get started": fastest first, each with its time, ticked when it works. Gone once the required ones are. */
function FirstRun({ steps }: { steps: FirstRunStep[] }) {
  const { done, total } = firstRunProgress(steps);
  return (
    <section className="firstrun" aria-labelledby="firstrun-title">
      <div className="firstrun__head">
        <h3 id="firstrun-title">Get started</h3>
        <span className="firstrun__count">{done} of {total} done</span>
        <a className="firstrun__guide" href={SETUP_GUIDE} target="_blank" rel="noreferrer">Setup guide →</a>
      </div>
      <ol className="firstrun__steps">
        {steps.map((s) => (
          <li key={s.id} className={`firstrun__step${s.done ? " is-done" : ""}`}>
            <span className="firstrun__mark" aria-hidden="true">{s.done ? "✓" : ""}</span>
            <span className="firstrun__label">
              {s.label} <span className="firstrun__time">· {s.time}</span>
              {s.optional ? <span className="firstrun__opt">Optional</span> : null}
            </span>
            {s.done ? <span className="firstrun__sr">, done</span> : (
              <span className="firstrun__todo">
                {s.todo} · <a href={s.href} target="_blank" rel="noreferrer">How</a>
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
