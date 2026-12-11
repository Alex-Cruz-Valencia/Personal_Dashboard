"use client";

import { useEffect, useRef } from "react";

/**
 * A section's heading. After you pick a section, focus moves here, so a keyboard or screen-reader
 * user lands on what opened (on phones the list they picked from is gone).
 */
export function SectionHeading({ id, children }: { id: string; children: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body || active.closest(".setp__nav")) ref.current?.focus({ preventScroll: true });
  }, [id]);
  return (
    <h2 ref={ref} id={`setp-${id}`} className="card__title setp__title" tabIndex={-1}>
      {children}
    </h2>
  );
}
