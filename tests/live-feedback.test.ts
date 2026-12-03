import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { RecallTracker, summarize } from "../src/memorize/recall";
import { auditRecitation, type AuditWord } from "../src/memorize/audit";
import { indexQuran } from "../src/lib/quran";
const quran = indexQuran(JSON.parse(readFileSync("public/quran.json", "utf8")));
const words: AuditWord[] = JSON.parse(
  readFileSync("public/verification/112.json", "utf8"),
).words;
const phones = (text: string) =>
  Array.from(text, (p, i) => ({ p, conf: 0.95, start: i, end: i + 1 }));
const fresh = () =>
  new RecallTracker(quran, { surah: 112, fromAyah: 1, toAyah: 4 });
describe("live evidence and feedback", () => {
  it("does not move to the next ayah from a shared word while a distant verse is forming", () => {
    const t = new RecallTracker(quran, { surah: 107, fromAyah: 1, toAyah: 7 });
    t.previewAudit({
      throughMs: 3000,
      settledThroughMs: 1000,
      words: [
        {
          surah: 107,
          ayah: 1,
          word: 4,
          status: "supported",
          observed: "",
          confidence: 0.95,
          endMs: 1000,
        },
        {
          surah: 107,
          ayah: 2,
          word: 1,
          status: "omitted",
          observed: "",
          confidence: 0,
        },
        {
          surah: 107,
          ayah: 2,
          word: 2,
          status: "supported",
          observed: "shared prefix",
          confidence: 0.95,
          endMs: 2500,
        },
      ],
    });
    expect(t.snapshot.words[t.snapshot.cursor].ayah).toBe(1);
    expect(t.snapshot.liveFeedback).toBeUndefined();
    expect(
      t.snapshot.words.filter((w) => w.ayah === 2).some((w) => w.revealed),
    ).toBe(false);
  });
  it("shows a missing opening word during recitation, without finishing", () => {
    const t = fresh();
    t.previewAudit(
      auditRecitation(
        words,
        phones(
          words
            .filter((w) => w.ayah === 1 && w.word > 1)
            .map((w) => w.forms[0])
            .join("|"),
        ),
      ),
    );
    expect(t.snapshot.liveFeedback).toMatchObject({
      kind: "omitted",
      location: { ayah: 1, word: 1 },
    });
    expect(t.snapshot.words[0].revealed).toBe(false);
    expect(summarize(t.snapshot).percent).toBeNull();
    t.hint(t.snapshot.liveFeedback!.location);
    expect(t.snapshot.words[0]).toMatchObject({ revealed: true, hinted: true });
  });
  it("does not accuse a partially spoken first word", () => {
    const t = fresh();
    t.previewAudit(auditRecitation(words, phones("ق")));
    expect(t.snapshot.liveFeedback).toBeUndefined();
    t.previewAudit({
      ...auditRecitation(words, phones("قu")),
      throughMs: 5000,
    });
    expect(t.snapshot.liveFeedback).toBeUndefined();
  });
  it("advances from speech even when the position tracker never locks", () => {
    const t = fresh();
    t.previewAudit(
      auditRecitation(
        words,
        phones(
          words
            .filter((w) => w.ayah <= 3)
            .map((w) => w.forms[0])
            .join("|"),
        ),
      ),
    );
    expect(t.snapshot.words[t.snapshot.cursor].ayah).toBe(3);
    expect(
      t.snapshot.words.filter((w) => w.ayah === 3).every((w) => w.revealed),
    ).toBe(true);
  });
  it("does not turn recognition uncertainty into a memorization percentage", () => {
    const t = fresh();
    t.applyAudit({
      words: words.map((w, i) => ({
        ...w,
        status: i < 12 ? "supported" : "uncertain",
        observed: "test",
        confidence: 0.7,
      })),
    });
    expect(summarize(t.snapshot)).toMatchObject({
      percent: null,
      coverage: 80,
      unclear: 3,
      mistake: 0,
    });
  });
});
