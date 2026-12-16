"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { carriedQuery } from "@/lib/settings-registry";

/**
 * "← My day" above a page's title (Health), since the icon rail was archived. Keeps the same
 * presentation and location overrides the ⚙ menu's links keep (`CARRIED_PARAMS`).
 */
export function PageBack() {
  const query = Object.fromEntries(useSearchParams());
  return (
    <Link className="page-back" href={`/${carriedQuery(query)}`}>
      <span aria-hidden="true">←</span> My day
    </Link>
  );
}
