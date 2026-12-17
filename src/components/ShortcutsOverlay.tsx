"use client";

import { useEffect, useRef, useState } from "react";
import { SHORTCUTS_EVENT } from "@/lib/command-menu";
import { isHelpKey, SHORTCUTS } from "@/lib/shortcuts";
import { useCharacterKeys } from "./SingleKeys";

/**
 * `?` on every page (mounted beside the ⌘K menu in `Footline`), or "Keyboard shortcuts" in ⌘K: a
 * modal list of every single-key shortcut, grouped by where it works. Read from `lib/shortcuts.ts`,
 * the same table the panels act on, so the list can't drift from the keys.
 */
export function ShortcutsOverlay() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (!isHelpKey(e, target) || target?.closest?.("dialog")) return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(SHORTCUTS_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(SHORTCUTS_EVENT, onOpen);
    };
  }, []);

  return open ? <Sheet onClose={() => setOpen(false)} /> : null;
}

function Sheet({ onClose }: { onClose: () => void }) {
  const keysOn = useCharacterKeys();
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!opener.current && document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      // Focus goes back where it was, so a panel's keys carry on after a look at the list.
      opener.current?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="cdialog keys"
      aria-labelledby="keys-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "?") {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div className="cdialog__inner">
        <div className="keys__head">
          <h2 id="keys-title" className="cdialog__title">
            Keyboard shortcuts
          </h2>
          <button type="button" className="rq__btn" autoFocus onClick={onClose}>
            Close
          </button>
        </div>
        <p className="cdialog__body">
          {keysOn
            ? "Single keys work while their panel has focus, never inside a text field. Settings → General can turn them off."
            : "Single-key shortcuts are off (Settings → General). ⌘K, ⌘Z, Esc and the arrows still work."}
        </p>
        {SHORTCUTS.map((g) => (
          <section key={g.scope} className="keys__group" aria-labelledby={`keys-${g.scope}`}>
            <h3 id={`keys-${g.scope}`} className="keys__title">
              {g.title} <span className="keys__when">{g.when}</span>
            </h3>
            <dl className="keys__list">
              {g.items.map((s) => (
                <div key={s.does} className="keys__row">
                  <dt>
                    {s.keys.map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </dt>
                  <dd>{s.does}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </dialog>
  );
}
