import { describe, expect, it } from "vitest";
import { cleanSnippet, encodeAddresses, htmlToText, looksLikeHtml, newestPerThread, partsToText, replyRecipient } from "./mail-text";

describe("htmlToText", () => {
  it("keeps a link's address", () => {
    expect(htmlToText('<p>See <a href="https://x.co/doc?a=1&amp;b=2">the doc</a>.</p>')).toContain("the doc (https://x.co/doc?a=1&amp;b=2".replace("&amp;", "&"));
  });

  it("doesn't repeat a bare link", () => {
    expect(htmlToText('<a href="https://x.co">https://x.co</a>')).toBe("https://x.co");
  });

  it("decodes entities, named and numeric", () => {
    expect(htmlToText("R&amp;D &lt;now&gt; it&#39;s &#x2014; caf&eacute;")).toBe("R&D <now> it's — caf&eacute;");
  });

  it("keeps paragraphs apart and drops styles", () => {
    expect(htmlToText("<style>p{color:red}</style><p>One</p><p>Two<br>Three</p>")).toBe("One\nTwo\nThree");
  });
});

describe("encodeAddresses", () => {
  it("leaves plain ASCII alone", () => {
    expect(encodeAddresses('"Priya R" <p@x.co>')).toBe('"Priya R" <p@x.co>');
  });

  it("encodes only the name", () => {
    const out = encodeAddresses('"José Núñez" <j@x.co>');
    expect(out).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <j@x\.co>$/);
    expect(Buffer.from(out.split("?")[3], "base64").toString()).toBe("José Núñez");
  });

  it("handles several addresses", () => {
    expect(encodeAddresses("José <j@x.co>, Ann <a@x.co>")).toMatch(/^=\?UTF-8.*\?= <j@x\.co>, Ann <a@x\.co>$/);
  });
});

describe("replyRecipient", () => {
  const h = { from: "Ann <a@x.co>", replyTo: "", to: "Me <me@x.co>" };

  it("replies to the sender", () => {
    expect(replyRecipient(h, "me@x.co")).toBe("Ann <a@x.co>");
  });

  it("prefers Reply-To", () => {
    expect(replyRecipient({ ...h, replyTo: "list@x.co" }, "me@x.co")).toBe("list@x.co");
  });

  it("doesn't address you when the message is your own", () => {
    expect(replyRecipient({ from: "Me <ME@x.co>", replyTo: "", to: "Ann <a@x.co>" }, "me@x.co")).toBe("Ann <a@x.co>");
  });
});

describe("cleanSnippet", () => {
  it("decodes entities and drops preview padding", () => {
    expect(cleanSnippet("Review 3+ items &amp; you&#39;ll save ‌ ‌ ‌­ now")).toBe("Review 3+ items & you'll save now");
  });
});

describe("looksLikeHtml", () => {
  it("spots markup sent as plain text", () => {
    expect(looksLikeHtml('<!doctype html><html xmlns="x"><head>')).toBe(true);
    expect(looksLikeHtml("Apply now.\n<center>\n<table role=\"presentation\">")).toBe(true);
  });

  it("leaves ordinary text alone, even with a stray angle bracket", () => {
    expect(looksLikeHtml("Meet at 3 <or 4> if that works.\nThanks, Jo")).toBe(false);
  });
});

describe("partsToText", () => {
  it("uses the plain part when it's really text", () => {
    expect(partsToText("Hi Jordan,\n\nSee you Friday.", "<p>ignored</p>")).toBe("Hi Jordan,\n\nSee you Friday.");
  });

  it("uses the HTML part when the plain one is markup", () => {
    expect(partsToText("<!doctype html><html><body><p>raw</p></body></html>", "<p>Invest with <b>just $1</b></p>")).toBe("Invest with just $1");
  });

  it("converts markup in the plain part when there's no HTML part", () => {
    expect(partsToText("Apply for aid. ‌ ‌ ‌\n<center><table><tr><td>Click <a href=\"https://x.gov/a\">here</a></td></tr></table></center>", null)).toBe(
      "Apply for aid.\nClick here (https://x.gov/a)",
    );
  });

  it("returns nothing when there's no text at all", () => {
    expect(partsToText(null, null)).toBe("");
  });
});

describe("htmlToText padding", () => {
  it("drops padding written as entities", () => {
    expect(htmlToText("<p>Apply now.</p>&zwnj; &zwnj; &zwnj;&shy;<p>Click here</p>")).toBe("Apply now.\nClick here");
  });
});

describe("decodeEntities", () => {
  it("knows the typographic names newsletters use", () => {
    expect(htmlToText("<p>FAFSA &reg; Form &mdash; it&rsquo;s here&hellip;</p>")).toBe("FAFSA ® Form — it’s here…");
  });
});

describe("newestPerThread", () => {
  it("keeps one message per conversation, the newest, in Gmail's order", () => {
    expect(
      newestPerThread([
        { id: "m5", threadId: "t1" },
        { id: "m4", threadId: "t2" },
        { id: "m3", threadId: "t1" },
        { id: "m2" },
        { id: "m1", threadId: "t3" },
      ]),
    ).toEqual(["m5", "m4", "m2", "m1"]);
  });
});
