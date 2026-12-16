"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { clearUndo, useUndoOffer } from "@/lib/undo";

const SHOW_MS = 8000;

/** "Task completed · Undo" at the bottom of the page. ⌘Z works while it shows. */
export function UndoToast() {
  const router = useRouter();
  const offer = useUndoOffer();
  const [failed, setFailed] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  // Which offer is being hovered or focused: a toast that leaves while held fires no leave or
  // blur, so tying the hold to its id lets the next one start fresh.
  const [hovered, setHovered] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const [hidden, setHidden] = useState(false);
  const running = useRef(false);
  const id = offer?.id ?? null;
  const paused = (id !== null && (hovered === id || focused === id)) || hidden;

  // A hidden tab can't be read, so the clock only runs while the page is showing.
  useEffect(() => {
    const sync = () => setHidden(document.visibilityState === "hidden");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  // Hovering or focusing it (mouse or keyboard) holds it open, so it can't vanish as you reach for it.
  useEffect(() => {
    if (!offer || paused) return;
    const t = setTimeout(clearUndo, SHOW_MS);
    return () => clearTimeout(t);
  }, [offer, paused]);

  const take = async () => {
    if (!offer || running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await offer.undo();
      clearUndo();
      router.refresh();
    } catch {
      setFailed(offer.id);
    }
    running.current = false;
    setBusy(false);
  };

  useEffect(() => {
    if (!offer) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.key.toLowerCase() !== "z" || el.matches("input, textarea, [contenteditable]")) return;
      e.preventDefault();
      void take();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!offer) return null;
  const didFail = failed === offer.id;
  return (
    <div
      className="undo"
      role="status"
      onMouseEnter={() => setHovered(offer.id)}
      onMouseLeave={() => setHovered(null)}
      onFocus={() => setFocused(offer.id)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(null);
      }}
    >
      <span>{didFail ? "Couldn't undo that." : offer.text}</span>
      {didFail ? null : (
        <button type="button" className="undo__btn" disabled={busy} onClick={take}>
          {busy ? "Undoing…" : "Undo"}
        </button>
      )}
    </div>
  );
}
