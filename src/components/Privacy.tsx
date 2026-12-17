"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { writePrefs } from "@/lib/prefs-cookie";
import { characterKeyAllowed } from "@/lib/shortcuts";

/**
 * Privacy mode on the client. The server already redacted the data (`lib/privacy.ts`); this only
 * keeps the page from asking for more: popovers that load details, Clarify, the day review, full
 * messages and anything that writes a placeholder back (a dragged "Task" block, an edited name).
 */
const Ctx = createContext(false);

export function PrivacyProvider({ on, children }: { on: boolean; children: ReactNode }) {
  return <Ctx.Provider value={on}>{children}</Ctx.Provider>;
}

/** True while privacy mode is on: leave details closed. */
export function usePrivacy(): boolean {
  return useContext(Ctx);
}

/** ⇧P: not one of Todoist's keys, and Clarify and the day review use plain letters only. */
export const PRIVACY_KEY = { key: "P", label: "⇧P" } as const;

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

/**
 * Switches privacy mode and re-renders from the server. Turning it on blurs the page at once
 * (`data-privacy-pending` on <html>) until the redacted render arrives, so nothing lingers on a
 * shared screen in between. A `?privacy=` in the address bar would win over the cookie, so it goes.
 */
export function usePrivacyToggle(on: boolean) {
  const router = useRouter();
  return useCallback(() => {
    const next = on ? "off" : "on";
    if (next === "on") document.documentElement.dataset.privacyPending = "1";
    writePrefs({ privacy: next });
    const url = new URL(window.location.href);
    if (url.searchParams.has("privacy")) {
      url.searchParams.delete("privacy");
      router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
    } else {
      router.refresh();
    }
  }, [on, router]);
}

/**
 * The ⇧P shortcut on every page that renders it, and, while privacy mode is on, a quiet badge with
 * a one-click way out. Rendered by the day page and Health.
 */
export function PrivacyControl({ on }: { on: boolean }) {
  const toggle = usePrivacyToggle(on);
  const [pending, setPending] = useState(false);

  // The redacted render has arrived (or privacy went off): lift the cover.
  useEffect(() => {
    delete document.documentElement.dataset.privacyPending;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPending(false);
  }, [on]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Some keyboards and automation report "p" with Shift held, so the letter is compared either case.
      if (e.key.toUpperCase() !== PRIVACY_KEY.key || !e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.repeat || typing(e.target) || !characterKeyAllowed(e)) return;
      e.preventDefault();
      setPending(true);
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  if (!on) return null;
  return (
    <div className="privacy-badge" role="status">
      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          d="M2 8s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4Zm4.2 0a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 0 0-3.6 0ZM2.5 13.5l11-11"
        />
      </svg>
      <span>Private</span>
      <button
        type="button"
        className="privacy-badge__off"
        disabled={pending}
        title={`Show details (${PRIVACY_KEY.label})`}
        onClick={() => {
          setPending(true);
          toggle();
        }}
      >
        Show details
      </button>
    </div>
  );
}
