"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { KEY_FIELDS, type KeyVar } from "@/lib/keys/fields";
import type { KeysView } from "@/lib/settings-connections";
import { ConfirmDialog } from "../ConfirmDialog";

/**
 * Enter, replace or remove a source's keys (Settings phase 2). Write-only: a saved value never
 * comes back, so a saved variable shows only "Saved · 3 min ago". A variable set in the environment
 * can't be changed here. Each save is checked by the server with one read-only call first.
 */
export function KeyForm({ name, vars, keys, open: startOpen }: { name: string; vars: readonly KeyVar[]; keys: KeysView; open: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  // Saved variables the user chose to replace (their inputs show).
  const [replacing, setReplacing] = useState<KeyVar[]>([]);
  const [values, setValues] = useState<Partial<Record<KeyVar, string>>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [removing, setRemoving] = useState<KeyVar | null>(null);

  const editable = vars.filter((v) => keys.vars[v].from === "none" || replacing.includes(v));
  const filled = editable.filter((v) => values[v]?.trim());
  const checked = vars.some((v) => KEY_FIELDS[v].check);

  const send = async (body: { set?: Partial<Record<KeyVar, string>>; remove?: KeyVar[] }, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/settings/keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setMessage({ ok: false, text: out.error ?? "Couldn't save it. Try again." });
        return;
      }
      setValues({});
      setReplacing([]);
      setRemoving(null);
      setMessage({ ok: true, text: done });
      router.refresh();
    } catch {
      setMessage({ ok: false, text: "Couldn't reach the dashboard. Try again." });
    } finally {
      setBusy(false);
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!filled.length) return;
    send({ set: Object.fromEntries(filled.map((v) => [v, values[v]!.trim()])) }, `${checked ? "Checked and saved" : "Saved"}. ${name} uses it from now on.`);
  };

  if (!open) {
    return (
      <div className="setp__inline">
        <button type="button" className="rq__btn" onClick={() => setOpen(true)}>
          Change keys
        </button>
        {message ? <span className="setp__hint" role="status">{message.text}</span> : null}
      </div>
    );
  }

  return (
    <form className="setp__env" onSubmit={save} aria-label={`${name} keys`}>
      <span className="setp__env-title">
        {checked
          ? `Checked with ${name} before they’re saved, stored encrypted, and never shown again.`
          : "Stored encrypted and never shown again. Composio isn’t checked here: the next page load shows whether it works."}
      </span>
      {vars.map((v) => {
        const f = KEY_FIELDS[v];
        const src = keys.vars[v];
        const id = `key-${v}`;
        if (src.from === "env") {
          return (
            <div key={v} className="setp__inline">
              <span className="setp__label">{f.label}</span>
              <span className="setp__hint">Set by the environment ({v})</span>
            </div>
          );
        }
        if (src.from === "saved" && !replacing.includes(v)) {
          return (
            <div key={v} className="setp__inline">
              <span className="setp__label">{f.label}</span>
              <span className="setp__hint">Saved in Settings · {src.when}</span>
              <button type="button" className="rq__btn" disabled={busy} aria-label={`Replace the saved ${f.label}`} onClick={() => setReplacing((r) => [...r, v])}>
                Replace
              </button>
              <button type="button" className="rq__btn" disabled={busy} aria-label={`Remove the saved ${f.label}`} onClick={() => { setMessage(null); setRemoving(v); }}>
                Remove
              </button>

            </div>
          );
        }
        return (
          <div key={v} className="setp__inline">
            <label className="setp__label" htmlFor={id}>
              {f.label}
            </label>
            <input
              id={id}
              className="rq__input"
              type={f.secret ? "password" : "text"}
              autoComplete="off"
              spellCheck={false}
              value={values[v] ?? ""}
              onChange={(e) => setValues((s) => ({ ...s, [v]: e.target.value }))}
              disabled={busy}
            />
            {src.from === "saved" ? (
              <button type="button" className="rq__btn" disabled={busy} onClick={() => { setReplacing((r) => r.filter((x) => x !== v)); setValues((s) => ({ ...s, [v]: "" })); }}>
                Keep saved
              </button>
            ) : null}
          </div>
        );
      })}
      <div className="setp__inline">
        {editable.length ? (
          <button type="submit" className="rq__btn rq__btn--primary" disabled={busy || !filled.length}>
            {busy ? (checked ? "Checking…" : "Saving…") : checked ? "Check and save" : "Save"}
          </button>
        ) : null}
        {!startOpen ? (
          <button type="button" className="rq__btn" disabled={busy} onClick={() => { setOpen(false); setReplacing([]); setValues({}); setRemoving(null); }}>
            Done
          </button>
        ) : null}
        <span className={`setp__hint${message && !message.ok ? " setp__detail" : ""}`} role="status">
          {message?.text ?? ""}
        </span>
      </div>
      {removing ? (
        <ConfirmDialog
          title={`Remove the saved ${KEY_FIELDS[removing].label.toLowerCase()}?`}
          confirmLabel="Remove"
          busyLabel="Removing…"
          busy={busy}
          error={message && !message.ok ? message.text : null}
          onConfirm={() => send({ remove: [removing] }, `Removed. ${name} no longer uses it.`)}
          onCancel={() => { setRemoving(null); setMessage(null); }}
        >
          <p>{name} stops working until a new one is entered here or set in the environment. The saved value is deleted, so this can&apos;t be undone.</p>
        </ConfirmDialog>
      ) : null}
    </form>
  );
}
