import type { ReactNode } from "react";
import Link from "next/link";
import type { DashboardSettings, Theme } from "@/lib/settings";
import type { ConnectionsView } from "@/lib/connections";
import type { PageId, PlaceId } from "@/lib/settings-registry";
import { ConnectionsLink } from "./ConnectionsLink";
import { SettingsPanel } from "./SettingsPanel";
import { CommandMenu } from "./CommandMenu";
import { ShortcutsOverlay } from "./ShortcutsOverlay";
import { QuickAdd } from "./QuickAdd";
import { SingleKeysSync } from "./SingleKeys";
import { features } from "@/lib/config";
import "./page-shell.css";

interface FootlineProps {
  /** The page's own line on the left: My day's "clear before…", the date elsewhere. */
  left: ReactNode;
  /** The page the ⚙ quick menu and the Connections link return to. */
  page: PageId;
  /** The page actually showing, when it isn't `page` (Settings); the ⚙ menu leaves it out. */
  here?: PlaceId;
  settings: DashboardSettings;
  /** The theme actually rendered (settings.theme may be "timed"). */
  shownTheme: Theme;
  /** This load's connection summary; pages that don't load every source leave it out (no dot). */
  health?: ConnectionsView["health"];
  /** "Refreshed 9:41am", on pages that refresh themselves. */
  stamp?: string;
}

/** The one footer of My day, Health and Settings. */
export function Footline({ left, page, here, settings, shownTheme, health, stamp }: FootlineProps) {
  // Q works wherever tasks can be written; privacy mode keeps every way of adding one shut.
  const quickAdd = features.todoist && settings.privacy !== "on";
  return (
    <footer className="footline">
      <SingleKeysSync on={settings.singleKeys !== "off"} />
      <div>{left}</div>
      <div className="footline__right">
        <nav className="footline__links" aria-label="Legal">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
        <ConnectionsLink health={health} from={page} />
        {/* keyed on the text, so each refresh remounts it and replays the pulse */}
        {stamp ? <span key={stamp} className="footline__stamp"><i aria-hidden />{stamp}</span> : null}
        <SettingsPanel settings={settings} shownTheme={shownTheme} page={page} here={here} />
      </div>
      <CommandMenu settings={settings} page={page} healthPage={features.health} quickAdd={quickAdd} />
      {quickAdd ? <QuickAdd /> : null}
      <ShortcutsOverlay />
    </footer>
  );
}
