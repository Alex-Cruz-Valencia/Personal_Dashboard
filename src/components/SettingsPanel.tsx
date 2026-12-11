"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { DashboardSettings, Theme } from "@/lib/settings";
import { quickSettings, settingsHref, type ChoiceDef, type PageId } from "@/lib/settings-registry";
import { writePrefs } from "@/lib/prefs-cookie";
import { Popover } from "./Popover";
import { Segmented } from "./settings/controls";
import { openCommandMenu } from "./CommandMenu";

/**
 * The footer's ⚙: a quick menu with the few settings people change often (privacy, theme,
 * palette, and density on My day), plus "All settings…" for the full page at /settings. Each
 * change writes the `dashboard_prefs` cookie and re-renders (URL query params still win; see
 * `settings.ts`). What it lists comes from `quickSettings` in `settings-registry.ts`.
 */
export function SettingsPanel({ settings, shownTheme, page }: { settings: DashboardSettings; shownTheme: Theme; page: PageId }) {
  const router = useRouter();
  const query = Object.fromEntries(useSearchParams());
  const btnRef = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);

  const toggle = () => {
    setAnchor((a) => (a ? null : (btnRef.current?.getBoundingClientRect() ?? null)));
  };

  const update = (patch: Partial<DashboardSettings>) => {
    writePrefs(patch);
    router.refresh();
  };

  const quick = quickSettings(page).filter((d): d is ChoiceDef => d.kind === "choice");

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="settings__trigger"
        aria-label="Quick settings"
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
        <Popover anchor={anchor} theme={shownTheme} onClose={() => setAnchor(null)} className="settings" ariaLabel="Quick settings">
          {quick.map((def) => (
            <div key={def.key} className="settings__field">
              <div className="settings__label">{def.key === "privacy" ? "Privacy (⇧P)" : def.label}</div>
              <Segmented
                label={def.label}
                value={String(settings[def.key])}
                options={def.options}
                wrap={def.wrap}
                onPick={(v) => update({ [def.key]: v } as Partial<DashboardSettings>)}
              />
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
