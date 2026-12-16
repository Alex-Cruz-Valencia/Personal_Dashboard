"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { settingsHref } from "@/lib/settings-registry";
import { missingLine, type DemoKind } from "@/lib/setup-stage";

/** The repo's setup guide, for the hosted demo (whose own Settings can't take keys). */
const SETUP_GUIDE = "https://github.com/Alex-Cruz-Valencia/Personal_Dashboard#readme";

/** A quiet line in place of the cards whose service isn't set up. */
export function SetupHint({ missing }: { missing: string[] }) {
  const query = Object.fromEntries(useSearchParams());
  const line = missingLine(missing);
  if (!line) return null;
  return (
    <p className="setuphint" role="note">
      {line} <Link href={settingsHref("connections", query, "day")}>Set up in Connections →</Link>
    </p>
  );
}

/** Over the demo: everything below is sample data, and where to make it yours. */
export function DemoBanner({ kind }: { kind: DemoKind }) {
  const query = Object.fromEntries(useSearchParams());
  return (
    <p className="demobanner" role="note">
      <strong>Sample data.</strong> Nothing here is anyone&rsquo;s real day.{" "}
      {kind === "hosted" ? (
        <a href={SETUP_GUIDE} target="_blank" rel="noreferrer">Set up your own →</a>
      ) : (
        <Link href={settingsHref("connections", query, "day")}>Connect your accounts →</Link>
      )}
    </p>
  );
}
