import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { inspectBasmalah } from "../src/memorize/basmalah";
import { auditRecitation, type AuditWord } from "../src/memorize/audit";
const reference = JSON.parse(
  readFileSync("public/verification/112.json", "utf8"),
);
const words: AuditWord[] = reference.basmalahWords;
const phones = (text: string, conf = 0.95) =>
  Array.from(text, (p, start) => ({ p, conf, start, end: start + 1 }));
describe("basmalah recognition without ayah credit", () => {
  it("keeps Al-Fatiha's numbered first ayah in the scored passage", () => {
    const fatiha = JSON.parse(
      readFileSync("public/verification/1.json", "utf8"),
    );
    const selected: AuditWord[] = fatiha.words.filter(
      (w: AuditWord) => w.ayah === 1,
    );
    const result = auditRecitation(
      selected,
      phones(selected.map((w) => w.forms[0]).join("|")),
      fatiha.prefixes,
    );
    expect(result.words.filter((w) => w.status === "supported")).toHaveLength(
      4,
    );
  });
  it("shows only the words actually recognized while the introduction is unfinished", () => {
    const result = inspectBasmalah(phones(words[0].forms[0] + "|ل"), words);
    expect(result).toMatchObject({
      heardWords: [1],
      complete: false,
      pending: true,
    });
  });
  it("recognizes legal connected and pause forms", () => {
    for (const prefix of reference.basmalahPrefixes)
      expect(inspectBasmalah(phones(prefix), words)).toMatchObject({
        heardWords: [1, 2, 3, 4],
        complete: true,
      });
  });
  it("does not claim uncertain audio or a different opening as recognized", () => {
    const text = words.map((w) => w.forms[0]).join("|");
    expect(inspectBasmalah(phones(text, 0.4), words)).toMatchObject({
      heardWords: [],
      complete: false,
      prefixComplete: true,
    });
    expect(inspectBasmalah(phones("قuل|هuوa"), words)).toBeUndefined();
  });
  it("leaves ayah words unassessed after the introduction and verifies them only after they are recited", () => {
    const selected: AuditWord[] = reference.words.filter(
      (w: AuditWord) => w.ayah === 1,
    );
    const basmalah = reference.basmalahPrefixes[0];
    expect(
      auditRecitation(
        selected,
        phones(basmalah),
        reference.prefixes,
      ).words.every((w) => w.status === "unassessed"),
    ).toBe(true);
    const result = auditRecitation(
      selected,
      phones(basmalah + "|" + selected.map((w) => w.forms[0]).join("|")),
      reference.prefixes,
    );
    expect(result.words.every((w) => w.status === "supported")).toBe(true);
  });
});
