"use client";

import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { carriedQuery, settingsFrom, settingsHref } from "@/lib/settings-registry";
import "./DashboardNav.css";

type NavId = "day" | "health" | "settings";

const ICONS: Record<NavId, React.ReactNode> = {
  day: <><rect x="4" y="5" width="16" height="16" rx="3" /><path d="M8 3v4M16 3v4M4 10h16M8 14h3M8 17h6" /></>,
  health: <><path d="M20.8 4.7a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.5a5.5 5.5 0 0 0 0-7.8Z" /><path d="M5 12h4l2-4 2 8 2-4h4" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></>,
};

/**
 * ARCHIVED (2026-12-15): not rendered anywhere. The footer's ⚙ menu (`SettingsPanel`, `placeLinks`)
 * and Health's "← My day" replaced it; see DESIGN_LOG. Its CSS keeps how to bring it back.
 *
 * The page rail: My day, Health and Settings. Links carry presentation overrides (the same
 * list Settings carries, `CARRIED_PARAMS`), never day-preview or auth parameters. Settings
 * remembers which page you came from, so its back link returns there.
 */
export function DashboardNav({ active }: { active: NavId }) {
  const current = Object.fromEntries(useSearchParams());
  const [dismissed, setDismissed] = useState<string | null>(null);
  const query = carriedQuery(current);
  const from = active === "settings" ? settingsFrom(current.from) : active;
  const links: { id: NavId; label: string; href: string }[] = [
    { id: "day", label: "My day", href: `/${query}` },
    { id: "health", label: "Health", href: `/health${query}` },
    { id: "settings", label: "Settings", href: settingsHref(null, current, from) },
  ];
  return (
    <nav className="dashboard-nav" aria-label="Dashboard pages">
      {links.map(({ id, label, href }) => <Link
        key={id}
        href={href}
        aria-label={label}
        aria-current={active === id ? "page" : undefined}
        data-label-hidden={dismissed === id ? true : undefined}
        onMouseEnter={() => setDismissed(null)}
        onMouseLeave={() => setDismissed(null)}
        onFocus={() => setDismissed(null)}
        onBlur={() => setDismissed(null)}
        onKeyDown={(event) => { if (event.key === "Escape") setDismissed(id); }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {ICONS[id]}
        </svg>
        <span className="dashboard-nav__label" aria-hidden="true">{label}</span>
      </Link>)}
    </nav>
  );
}
