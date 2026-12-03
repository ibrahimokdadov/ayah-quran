import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import type { EngineEvent } from "@tilawa/core";
import { parseTranslation, validRange } from "../src/listening/data";
import { PassageMatches } from "../src/listening/matches";
import {
  emptyJournal,
  upsertEntry,
  validJournal,
  type JournalEntry,
} from "../src/listening/journal";

const position = (
  surah: number,
  ayah: number,
  word: number,
  confidence = 0.95,
  state = "locked",
) =>
  ({
    type: "position",
    state,
    observed: [{ word: { surah, ayah, word }, confidence }],
  }) as EngineEvent;
describe("listening identification", () => {
  it("uses observed locked positions, never expected words or low-confidence guesses", () => {
    const tracker = new PassageMatches(() => 5);
    tracker.accept(position(1, 1, 1, 0.95, "ambiguous"));
    tracker.accept(position(1, 1, 2, 0.4));
    expect(tracker.passages()).toEqual([]);
    tracker.accept(position(1, 1, 1));
    tracker.accept(position(1, 1, 1));
    expect(tracker.passages()).toEqual([]);
    tracker.accept(position(1, 1, 2));
    expect(tracker.passages()).toEqual([{ surah: 1, fromAyah: 1, toAyah: 1 }]);
  });
  it("groups adjacent confirmed ayahs but preserves gaps, surah changes and heard order", () => {
    const tracker = new PassageMatches(() => 5);
    for (const [s, a] of [
      [1, 2],
      [1, 3],
      [1, 6],
      [112, 1],
      [112, 2],
    ]) {
      tracker.accept(position(s, a, 1));
      tracker.accept(position(s, a, 2));
    }
    expect(tracker.passages()).toEqual([
      { surah: 1, fromAyah: 2, toAyah: 3 },
      { surah: 1, fromAyah: 6, toAyah: 6 },
      { surah: 112, fromAyah: 1, toAyah: 2 },
    ]);
  });
  it("accepts genuine single-word ayahs and rejects invalid locations and unresolved holds", () => {
    const tracker = new PassageMatches(() => 1);
    tracker.accept(position(0, 1, 1));
    tracker.accept(position(1, 8, 1));
    tracker.accept(position(2, 1, 2));
    tracker.accept({ ...position(2, 1, 1), spanHold: true } as EngineEvent);
    expect(tracker.passages()).toEqual([]);
    tracker.accept(position(2, 1, 1));
    expect(tracker.passages()).toHaveLength(1);
  });
});
describe("sourced translation", () => {
  const raw = readFileSync("public/translations/en.pickthall.txt", "utf8");
  it("contains one unmodified translation for every ayah", () => {
    const parsed = parseTranslation(raw);
    expect(parsed.size).toBe(6236);
    for (const line of raw.split(/\r?\n/).filter((s) => /^\d+\|/.test(s))) {
      const [s, a, ...text] = line.split("|");
      expect(parsed.get(`${s}:${a}`)).toBe(text.join("|"));
    }
    expect(parsed.get("94:6")).toBe("Lo! with hardship goeth ease;");
  });
  it("rejects missing and duplicate translations", () => {
    expect(() => parseTranslation("1|1|Incomplete")).toThrow();
    expect(() => parseTranslation(`${raw}\n1|1|Duplicate`)).toThrow();
    expect(validRange({ surah: 94, fromAyah: 1, toAyah: 9 })).toBe(false);
  });
});
describe("private journal", () => {
  const entry: JournalEntry = {
    id: "entry",
    createdAt: "2026-11-24T10:00:00Z",
    updatedAt: "2026-11-24T10:00:00Z",
    source: "manual",
    passages: [{ surah: 94, fromAyah: 5, toAyah: 6 }],
    reflection: "A thought to return to.",
  };
  it("updates an entry without duplicating it or changing its creation date", () => {
    const first = upsertEntry(emptyJournal(), entry);
    const next = upsertEntry(first, {
      ...entry,
      reflection: "An updated thought.",
      updatedAt: "2026-11-25T10:00:00Z",
    });
    expect(next.entries).toHaveLength(1);
    expect(next.entries[0].createdAt).toBe(entry.createdAt);
    expect(next.entries[0].reflection).toBe("An updated thought.");
    expect(first.entries[0].reflection).toBe(entry.reflection);
  });
  it("rejects corrupt entries, invalid passages, and oversized reflections", () => {
    expect(validJournal(null)).toBe(false);
    for (const changes of [
      { passages: [] },
      { reflection: "x".repeat(10001) },
      { createdAt: "invalid" },
      { passages: [{ surah: 999, fromAyah: 1, toAyah: 1 }] },
    ]) {
      expect(
        validJournal({ version: 1, entries: [{ ...entry, ...changes }] }),
      ).toBe(false);
    }
  });
});
