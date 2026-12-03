import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import type { AuditWord } from "../src/memorize/audit";
import {
  PassageMatcher,
  type PhraseRow,
} from "../src/memorize/passage-matcher";
const rows: PhraseRow[] = JSON.parse(
  readFileSync("public/verification/phrases.json", "utf8"),
);
const phones = (text: string, conf = 0.95) =>
  Array.from(text + "|", (p, start) => ({ p, conf, start, end: start + 1 }));
describe("global phrase evidence independent of local position", () => {
  it("finds a different surah from its spoken phrase", () => {
    const matcher = new PassageMatcher(rows);
    const e = matcher.accept(phones("قuل|ءaعUذu|بiرaبi|لفaلaقi"));
    expect(e?.observed[0].word).toMatchObject({ surah: 113, ayah: 1 });
  });
  it("refuses single words and unclear phonemes", () => {
    expect(new PassageMatcher(rows).accept(phones("قuل"))).toBeUndefined();
    expect(
      new PassageMatcher(rows).accept(phones("قuل|ءaعUذu|بiرaبi|لفaلaقi", 0.4)),
    ).toBeUndefined();
  });
  it("recovers a distant passage without depending on the selected surah", () => {
    const phrase = rows.find((r) => r[1] === 2 && r[2] === 20)!;
    expect(
      new PassageMatcher(rows).accept(phones(phrase[0]))?.observed[0].word,
    ).toMatchObject({ surah: 2, ayah: 20 });
  });
});

it("does not match lam inside walam and invent a different-surah jump", () => {
  expect(
    new PassageMatcher(rows).accept(phones("وaلaم|يaكu|لaهU"))?.observed[0].word
      .surah,
  ).not.toBe(4);
});

it("recognizes the complete two-word Al-Ikhlas ayah without relying on the SDK location", () => {
  const words: AuditWord[] = JSON.parse(
    readFileSync("public/verification/112.json", "utf8"),
  ).words;
  const short = words.filter((w) => w.ayah === 2);
  const text = short.map((w) => w.forms[0]).join("|");
  expect(
    new PassageMatcher(rows, words).accept(phones(text))?.observed[0].word,
  ).toMatchObject({ surah: 112, ayah: 2, word: 2 });
  expect(
    new PassageMatcher(rows, words).accept(phones(text, 0.4)),
  ).toBeUndefined();
});

it("does not choose between repeated short ayahs in the selected surah", () => {
  const words: AuditWord[] = [1, 2].flatMap((ayah) => [
    { surah: 55, ayah, word: 1, forms: ["abc"] },
    { surah: 55, ayah, word: 2, forms: ["def"] },
  ]);
  expect(
    new PassageMatcher([], words).accept(phones("abc|def")),
  ).toBeUndefined();
});
