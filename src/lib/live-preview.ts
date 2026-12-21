"use client";

/**
 * A setting shown on the live page before it's saved: hovering or focusing a choice sets its
 * `data-*` attribute on every `.morning` (the page and its scene), so the real cards over the real
 * sky change at once, with no reload and nothing written. Leaving puts back what was there; picking
 * keeps the new value until the refresh brings the saved one (the same, so React leaves it be).
 * Only presentation attributes the CSS reads (`ChoiceDef.preview`), never data.
 */

type Attr = "cards" | "glass";

/** What each `.morning` had before the preview started, per attribute. */
const before = new Map<Attr, Map<HTMLElement, string | undefined>>();

const pages = () => Array.from(document.querySelectorAll<HTMLElement>(".morning"));

export function showPreview(attr: Attr, value: string): void {
  if (!before.has(attr)) before.set(attr, new Map(pages().map((el) => [el, el.dataset[attr]])));
  for (const el of before.get(attr)!.keys()) el.dataset[attr] = value;
}

/** Put back what was there before the preview. */
export function endPreview(attr: Attr): void {
  const saved = before.get(attr);
  if (!saved) return;
  for (const [el, v] of saved) {
    if (v === undefined) delete el.dataset[attr];
    else el.dataset[attr] = v;
  }
  before.delete(attr);
}

/** Keep the previewed value: it's being saved, so there's nothing to put back. */
export function keepPreview(attr: Attr, value: string): void {
  for (const el of before.get(attr)?.keys() ?? pages()) el.dataset[attr] = value;
  before.delete(attr);
}
