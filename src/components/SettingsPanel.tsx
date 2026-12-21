"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { DashboardSettings, Theme } from "@/lib/settings";
import { placeLinks, quickRows, settingsHref, type PageId, type PlaceId } from "@/lib/settings-registry";
import { writePrefs } from "@/lib/prefs-cookie";
import { Popover } from "./Popover";
import { Segmented } from "./settings/controls";
import { openCommandMenu } from "./CommandMenu";

/**
 * The footer's ⚙, the way between pages since the icon rail was archived (2026-12-15): first the
 * other pages (My day, Health, Settings minus the one you're on, `placeLinks`), then the few settings
 * people change often (privacy, theme, palette, and density on My day), plus "All settings…" and the
 * ⌘K search. Each change writes the `dashboard_prefs` cookie and re-renders (URL query params still
 * win; see `settings.ts`). What it lists comes from `quickRows` in `settings-registry.ts`: Card opacity
 * previews each choice on the live page under the menu as you point at it (`lib/live-preview.ts`).
 * `page` is the dashboard the menu's settings apply to (Settings passes where it was opened from);
 * `here` is the page actually showing, left out of the page links.
 */
export function SettingsPanel({ settings, shownTheme, page, here = page }: { settings: DashboardSettings; shownTheme: Theme; page: PageId; here?: PlaceId }) {
  const router = useRouter();
  const query = Object.fromEntries(useSearchParams());
  const btnRef = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);

  const pagesRef = useRef<HTMLElement>(null);
  const open = anchor != null;

  // The card is portalled to the end of <body>: move focus into it on open, so Tab and screen
  // readers land on its first link, and give it back to the ⚙ when Esc or a close leaves it nowhere.
  useEffect(() => {
    if (open) pagesRef.current?.querySelector<HTMLElement>("a")?.focus();
  }, [open]);

  const close = () => {
    setAnchor(null);
    const active = document.activeElement;
    if (!active || active === document.body) btnRef.current?.focus();
  };

  const toggle = () => {
    setAnchor((a) => (a ? null : (btnRef.current?.getBoundingClientRect() ?? null)));
  };

  const update = (patch: Partial<DashboardSettings>) => {
    writePrefs(patch);
    router.refresh();
  };

  const quick = quickRows(page, settings);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="settings__trigger"
        aria-label="Pages and settings"
        aria-haspopup="dialog"
        aria-expanded={anchor != null}
        onClick={toggle}
      >
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Zm7.4-2.9 2 1.5-2 3.5-2.3-.9a7.6 7.6 0 0 1-1.4.8l-.4 2.4h-4l-.4-2.4a7.6 7.6 0 0 1-1.4-.8l-2.3.9-2-3.5 2-1.5a7.7 7.7 0 0 1 0-1.6l-2-1.5 2-3.5 2.3.9a7.6 7.6 0 0 1 1.4-.8l.4-2.4h4l.4 2.4c.5.2 1 .5 1.4.8l2.3-.9 2 3.5-2 1.5a7.7 7.7 0 0 1 0 1.6Z"
          />
        </svg>
      </button>

      {anchor ? (
        <Popover anchor={anchor} theme={shownTheme} onClose={close} className="settings" ariaLabel="Pages and settings">
          <nav ref={pagesRef} className="settings__pages" aria-label="Pages">
            {placeLinks(here, query, page).map((l) => (
              <Link key={l.id} className="settings__page" href={l.href} onClick={() => setAnchor(null)}>
                {l.label}
              </Link>
            ))}
          </nav>
          {quick.map(({ def, note }) => (
            <div key={def.key} className="settings__field">
              <div className="settings__label">{def.key === "privacy" ? "Privacy (⇧P)" : def.label}</div>
              {note ? (
                <p className="settings__hint">{note}</p>
              ) : (
                <Segmented
                  label={def.label}
                  value={String(settings[def.key])}
                  options={def.options}
                  wrap={def.wrap}
                  preview={def.preview}
                  onPick={(v) => update({ [def.key]: v } as Partial<DashboardSettings>)}
                />
              )}
              {def.preview && !note ? <p className="settings__hint">Point at a choice to see it on the page; click to keep it.</p> : null}
            </div>
          ))}
          <Link className="settings__all" href={settingsHref(null, query, page)}>
            All settings…
          </Link>
          <button
            type="button"
            className="settings__all"
            onClick={() => {
              setAnchor(null);
              openCommandMenu();
            }}
          >
            Search settings… <kbd>⌘K</kbd>
          </button>
        </Popover>
      ) : null}
    </>
  );
}
