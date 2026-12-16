import { describe, expect, it } from "vitest";
import { findPlaceholders, placeholderMessage } from "./draft-placeholders";

const spots = (t: string) => findPlaceholders(t).map((p) => p.text);

describe("findPlaceholders", () => {
  it("finds bracketed, braced and angled spots", () => {
    expect(spots("Hi {name}, could we move it to [new date]? Thanks, <your name>")).toEqual(["{name}", "[new date]", "<your name>"]);
    expect(spots("Dear {{ first_name }},")).toEqual(["{{ first_name }}"]);
  });

  it("finds TODO-style markers, blanks and filler", () => {
    expect(spots("TODO: add the link. Sign here: ____ FIXME")).toEqual(["TODO", "____", "FIXME"]);
    expect(spots("Lorem ipsum dolor")).toEqual(["Lorem ipsum"]);
    expect(spots("See you (insert time) then")).toEqual(["(insert time)"]);
  });

  it("gives positions that select the spot", () => {
    const text = "Hi [Name], thanks";
    const [p] = findPlaceholders(text);
    expect(text.slice(p.start, p.end)).toBe("[Name]");
  });

  it("leaves ordinary writing alone", () => {
    expect(spots("Thanks Sam! Thursday at 2pm works. The venue is TBD; I'll confirm by Friday (todo list is long).")).toEqual([]);
    expect(spots("Write to <sam@example.com> or see <https://example.com>.")).toEqual([]);
    expect(spots("As noted in [1], the figures hold. See [the doc](https://example.com).")).toEqual([]);
    expect(spots("Line one<br>line two")).toEqual([]);
  });

  it("never reports overlapping spots twice", () => {
    expect(spots("[{name}]")).toEqual(["[{name}]"]);
  });
});

describe("placeholderMessage", () => {
  it("names the spots, once each, up to three", () => {
    expect(placeholderMessage(findPlaceholders("[a] [a] {b}"))).toBe("Fill in [a], {b} before saving.");
    expect(placeholderMessage(findPlaceholders("[a] [b] [c] [d] [e]"))).toBe("Fill in [a], [b], [c] and 2 more before saving.");
  });
});
