"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { buildCommands, searchCommands, type Command } from "@/lib/command-menu";
import { readPrefs, replacePrefs, writePrefs } from "@/lib/prefs-cookie";
import type { DashboardSettings } from "@/lib/settings";
import type { PageId } from "@/lib/settings-registry";
import { offerUndo } from "@/lib/undo";
import { openQuickAdd } from "./QuickAdd";

/** Anything can open the menu without a ref: the ⚙ quick menu's "Search settings…" does. */
export const OPEN_EVENT = "dashboard:command-menu";
export const openCommandMenu = () => window.dispatchEvent(new Event(OPEN_EVENT));

/**
 * ⌘K / Ctrl+K on every page (Settings phase 5): type to jump to a page, a settings section or a
 * setting, or set a choice in place ("dark" → Theme: Dark, with Undo). A native modal dialog with a
 * combobox: ↑↓ move, Enter runs, Escape closes, focus returns where it was.
 */
export function CommandMenu({ settings, page, healthPage, quickAdd = false }: { settings: DashboardSettings; page: PageId; healthPage: boolean; quickAdd?: boolean }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  return open ? <Menu settings={settings} page={page} healthPage={healthPage} quickAdd={quickAdd} onClose={() => setOpen(false)} /> : null;
}

/**
 * Once the page has the row, bring it into view, focus it (for keyboard and screen readers) and mark
 * it for two seconds. Client navigation doesn't update `:target`, so the page can't do this alone.
 */
function flashRow(id: string) {
  const until = Date.now() + 4000;
  const tick = () => {
    const el = document.getElementById(id);
    if (!el) {
      if (Date.now() < until) window.setTimeout(tick, 80);
      return;
    }
    el.scrollIntoView({ block: "center" });
    el.focus({ preventScroll: true });
    el.setAttribute("data-flash", "");
    window.setTimeout(() => el.removeAttribute("data-flash"), 2000);
  };
  window.setTimeout(tick, 0);
}

function Menu({ settings, page, healthPage, quickAdd, onClose }: { settings: DashboardSettings; page: PageId; healthPage: boolean; quickAdd: boolean; onClose: () => void }) {
  const router = useRouter();
  const query = Object.fromEntries(useSearchParams());
  const ref = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  // Built once per opening: the page re-renders after a change, and a reopened menu reads it fresh.
  const all = useMemo(() => buildCommands(settings, query, page, healthPage, quickAdd), []); // eslint-disable-line react-hooks/exhaustive-deps
  const results = searchCommands(all, text);
  const at = Math.min(active, Math.max(0, results.length - 1));

  useEffect(() => {
    const dialog = ref.current;
    if (!opener.current && document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (!dialog?.isConnected) opener.current?.focus();
    };
  }, []);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${at}"]`)?.scrollIntoView({ block: "nearest" });
  }, [at]);

  const run = (c: Command | undefined) => {
    if (!c) return;
    onClose();
    if (c.event) {
      // After the menu has closed, so whatever opens (the weekly review, the shortcuts list) gets focus from the page.
      const name = c.event;
      window.setTimeout(() => window.dispatchEvent(new Event(name)), 0);
      return;
    }
    if (c.action === "quick-add") {
      // After this dialog has closed and handed focus back, so Quick Add's own dialog can open.
      window.setTimeout(openQuickAdd, 0);
      return;
    }
    if (c.href) {
      router.push(c.href);
      const hash = c.href.split("#")[1];
      if (hash) flashRow(hash);
      return;
    }
    if (c.patch) {
      const before = readPrefs();
      writePrefs(c.patch);
      router.refresh();
      offerUndo(`${c.title}`, async () => {
        replacePrefs(before);
        router.refresh();
      });
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (results.length ? (Math.min(a, results.length - 1) + 1) % results.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (results.length ? (Math.min(a, results.length - 1) - 1 + results.length) % results.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(results[at]);
    }
  };

  return (
    <dialog
      ref={ref}
      className="cdialog cmdk"
      aria-label="Go to or change a setting"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="cmdk__inner">
        <input
          className="cmdk__input"
          role="combobox"
          aria-expanded="true"
          aria-controls="cmdk-list"
          aria-activedescendant={results[at] ? `cmdk-${at}` : undefined}
          aria-autocomplete="list"
          placeholder="Go to a page or setting, or type a value like “dark”…"
          value={text}
          autoFocus
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        <ul id="cmdk-list" ref={listRef} className="cmdk__list" role="listbox" aria-label="Results">
          {results.map((c, i) => (
            <li
              key={c.id}
              id={`cmdk-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === at}
              className={`cmdk__item${i === at ? " is-active" : ""}`}
              onMouseMove={() => setActive(i)}
              onClick={() => run(c)}
            >
              <span className="cmdk__title">{c.title}</span>
              <span className={`cmdk__hint${c.current ? " is-current" : ""}`}>{c.hint}</span>
            </li>
          ))}
          {!results.length ? <li className="cmdk__empty">Nothing matches “{text}”.</li> : null}
        </ul>
        <p className="cmdk__foot" aria-hidden="true">
          ↑↓ to move · Enter to open or set · Esc to close
        </p>
      </div>
    </dialog>
  );
}
