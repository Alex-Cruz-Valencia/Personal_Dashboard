/**
 * Unfilled spots in a reply draft (C74). The drafter is told to write "[new date]" rather than
 * invent a fact, so a draft can arrive with holes in it; saving one to Gmail puts a half-written
 * email one click from Send. A draft with any of these can't be saved until they're filled in,
 * here and in `/api/replies/[id]/draft/save`. Pure, so the page and the route share it.
 */

export interface Placeholder {
  /** The spot as written, e.g. "[new date]". */
  text: string;
  start: number;
  end: number;
}

const PATTERNS: RegExp[] = [
  // [new date], [Name], [insert link]: not a Markdown link's text, not a bare footnote number.
  /\[(?!\d+\])[^\[\]\n]{1,60}\](?!\()/g,
  // {name}, {{first_name}}
  /\{\{?\s*[A-Za-z_][\w\s.-]{0,40}\}\}?/g,
  // <name>, <insert date>: a word in angle brackets, never an address or a link.
  /<(?![a-z]+:\/\/)[A-Za-z][A-Za-z _-]{0,40}>/g,
  // (insert name), (add date here), (your name)
  /\((?:insert|add|fill in|your|enter)\b[^()\n]{0,40}\)/gi,
  // TODO, FIXME, XXX as written by a template or a model, in capitals.
  /\b(?:TODO|FIXME|XXX)\b/g,
  // A blank to write on: ___
  /_{3,}/g,
  /\blorem ipsum\b/gi,
];

/** Every unfilled spot in `text`, in order, without overlaps. */
export function findPlaceholders(text: string): Placeholder[] {
  const found: Placeholder[] = [];
  for (const re of PATTERNS) {
    for (const m of text.matchAll(re)) {
      const start = m.index ?? 0;
      // Markup-like tags that aren't placeholders.
      if (/^<\/?(?:br|p|b|i|div|span)>$/i.test(m[0])) continue;
      found.push({ text: m[0], start, end: start + m[0].length });
    }
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Placeholder[] = [];
  for (const p of found) {
    const last = out[out.length - 1];
    if (last && p.start < last.end) continue;
    out.push(p);
  }
  return out;
}

/** The sentence shown, and sent back by the save route, when a draft still has spots to fill. */
export function placeholderMessage(spots: Placeholder[]): string {
  const names = [...new Set(spots.map((p) => p.text))];
  const listed = names.slice(0, 3).join(", ") + (names.length > 3 ? ` and ${names.length - 3} more` : "");
  return `Fill in ${listed} before saving.`;
}
