"use client";

import { useEffect, useRef, useState } from "react";
import { backupFileName, buildBackup, LOCAL_PARTS, mergedSettings, parseBackup, planImport, type Change, type CheckedBackup } from "@/lib/backup";
import { readPrefs, replacePrefs } from "@/lib/prefs-cookie";
import type { DashboardSettings } from "@/lib/settings";

/** The state before the last import, for this tab only, so the reloaded page can offer Undo. */
const UNDO_KEY = "dashboard_import_undo";

interface Snapshot {
  settings: Partial<DashboardSettings>;
  local: Record<string, string | null>;
  count: number;
}

function readLocal(): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const p of LOCAL_PARTS) {
    try {
      out[p.key] = window.localStorage.getItem(p.key);
    } catch {
      out[p.key] = null;
    }
  }
  return out;
}

/** Today in this browser's own time zone, as Clarify's "later" days are. */
const todayIso = () => new Date().toLocaleDateString("en-CA");

type Preview = { backup: CheckedBackup; changes: Change[] };

/**
 * Settings → About & advanced → Back up: Export saves this browser's settings and its saved state as
 * one JSON file; Import reads one, shows what would change, and applies it on click. The page then
 * reloads so every card reads the new values, and Undo stays offered on it for this tab.
 */
export function BackupRow() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [undo, setUndo] = useState<Snapshot | null>(null);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(UNDO_KEY);
      // Reading storage after mount is the point: it's this tab's, never the server's.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setUndo(JSON.parse(raw) as Snapshot);
    } catch {
      /* nothing to undo */
    }
  }, []);

  const exportNow = () => {
    const now = new Date();
    const backup = buildBackup({ settings: readPrefs(), local: readLocal(), now });
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = backupFileName(now);
    a.click();
    URL.revokeObjectURL(url);
    setMessage("Exported. Import the file on another device or browser.");
  };

  const choose = async (file: File | undefined) => {
    setPreview(null);
    setMessage(null);
    if (!file) return;
    const parsed = parseBackup(await file.text(), { now: Date.now(), todayIso: todayIso() });
    if (fileRef.current) fileRef.current.value = "";
    if (!parsed.ok) {
      setMessage(parsed.error);
      return;
    }
    const changes = planImport({ settings: readPrefs(), local: readLocal() }, parsed.backup);
    if (!changes.length) {
      setMessage("That file matches this browser already; nothing to change.");
      return;
    }
    setPreview({ backup: parsed.backup, changes });
  };

  const apply = () => {
    if (!preview) return;
    const before = readLocal();
    const snapshot: Snapshot = { settings: readPrefs(), local: {}, count: preview.changes.length };
    for (const key of Object.keys(preview.backup.local)) snapshot.local[key] = before[key] ?? null;
    try {
      window.sessionStorage.setItem(UNDO_KEY, JSON.stringify(snapshot));
    } catch {
      /* no Undo, the import still applies */
    }
    replacePrefs(mergedSettings(snapshot.settings, preview.backup));
    try {
      for (const [key, value] of Object.entries(preview.backup.local)) window.localStorage.setItem(key, value);
    } catch {
      setMessage("This browser wouldn't save its part (private mode?). Settings were imported.");
    }
    // Cards keep some of this in memory; a fresh load reads it all again.
    window.location.reload();
  };

  const undoImport = () => {
    if (!undo) return;
    replacePrefs(undo.settings);
    try {
      for (const [key, value] of Object.entries(undo.local)) {
        if (value === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, value);
      }
      window.sessionStorage.removeItem(UNDO_KEY);
    } catch {
      /* storage refused: the settings part is undone */
    }
    window.location.reload();
  };

  const dismissUndo = () => {
    try {
      window.sessionStorage.removeItem(UNDO_KEY);
    } catch {
      /* fine */
    }
    setUndo(null);
  };

  return (
    <div className="setp__row">
      <div className="setp__text">
        <div className="setp__label">Back up settings</div>
        <p className="setp__desc">
          One file with this browser&rsquo;s settings, health check-ins and what you&rsquo;ve hidden or snoozed, to move them to another device. Never keys, tokens, or your mail, tasks or events.
        </p>
        <div className="setp__inline">
          <button type="button" className="rq__btn" onClick={exportNow}>
            Export
          </button>
          <button type="button" className="rq__btn" onClick={() => fileRef.current?.click()}>
            Import…
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void choose(e.target.files?.[0])} />
        </div>
        {undo ? (
          <div className="setp__inline">
            <span className="setp__hint" role="status">
              Imported {undo.count} change{undo.count === 1 ? "" : "s"}.
            </span>
            <button type="button" className="rq__btn" onClick={undoImport}>
              Undo import
            </button>
            <button type="button" className="rq__btn" onClick={dismissUndo}>
              Keep
            </button>
          </div>
        ) : null}
        {preview ? (
          <div className="setp__note" role="region" aria-label="What the import changes">
            <p className="setp__desc">
              {preview.backup.exportedAt ? `From an export on ${new Date(preview.backup.exportedAt).toLocaleString()}. ` : ""}
              Importing changes {preview.changes.length === 1 ? "this" : `these ${preview.changes.length}`}:
            </p>
            <ul className="setp__desc">
              {preview.changes.map((c) => (
                <li key={c.id}>
                  {c.label}: {c.from} → <strong>{c.to}</strong>
                </li>
              ))}
            </ul>
            {preview.backup.skipped.length ? <p className="setp__hint">Left out, since they didn&rsquo;t check out: {preview.backup.skipped.join(", ")}.</p> : null}
            <div className="setp__inline">
              <button type="button" className="rq__btn rq__btn--primary" onClick={apply}>
                Import {preview.changes.length} change{preview.changes.length === 1 ? "" : "s"}
              </button>
              <button type="button" className="rq__btn" onClick={() => setPreview(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}
        {message ? (
          <p className="setp__hint" role="status">
            {message}
          </p>
        ) : null}
      </div>
    </div>
  );
}
