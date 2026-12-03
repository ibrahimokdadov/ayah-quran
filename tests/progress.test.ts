import { describe, it, expect, vi } from "vitest";
import {
  afterDays,
  contextPassage,
  dueDifficulties,
  emptyProgress,
  localDay,
  recordRecall,
  saveRecitation,
  readProgress,
  type Finding,
  type Recitation,
} from "../src/lib/progress";
import { indexQuran, validPassage, type QuranRow } from "../src/lib/quran";
import { readFileSync } from "node:fs";

const finding = (overrides: Partial<Finding> = {}): Finding => ({
  id: "f1",
  surah: 1,
  ayah: 5,
  word: 1,
  kind: "transition",
  decision: "confirmed",
  ...overrides,
});
const session = (findings: Finding[], id = "s1"): Recitation => ({
  id,
  passage: { surah: 1, fromAyah: 1, toAyah: 7 },
  at: new Date(2026, 10, 24, 12).toISOString(),
  seconds: 60,
  source: "self-check",
  tracked: false,
  findings,
});

describe("saved browser data", () => {
  it("restores a valid personal plan", () => {
    const saved = saveRecitation(emptyProgress(), session([finding()]));
    vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(saved) });
    expect(readProgress()).toEqual({ progress: saved, warning: null });
    vi.unstubAllGlobals();
  });
  it("recovers from invalid or out-of-range data without overwriting it", () => {
    const setItem = vi.fn();
    for (const raw of [
      "{broken",
      "null",
      JSON.stringify({
        ...emptyProgress(),
        lastPassage: { surah: 999, fromAyah: 1, toAyah: 2 },
      }),
    ]) {
      vi.stubGlobal("localStorage", { getItem: () => raw, setItem });
      expect(readProgress().warning).toContain("left untouched");
      expect(readProgress().progress).toEqual(emptyProgress());
    }
    expect(setItem).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("a personal practice plan", () => {
  it("queues only learner-confirmed difficulties, not self-corrections, dismissed or unreviewed warnings", () => {
    const p = saveRecitation(
      emptyProgress(),
      session([
        finding(),
        finding({ id: "f2", ayah: 6, decision: "corrected" }),
        finding({ id: "f3", ayah: 7, decision: "misheard" }),
        finding({ id: "f4", ayah: 2, decision: undefined }),
      ]),
    );
    expect(p.difficulties).toHaveLength(1);
    expect(p.difficulties[0].ayah).toBe(5);
    expect(p.sessions[0].findings).toHaveLength(4);
  });
  it("counts recurrence once per session and saving a session is idempotent", () => {
    const s = session([finding(), finding({ id: "repeat" })]);
    let p = saveRecitation(emptyProgress(), s);
    expect(p.difficulties[0].occurrences).toBe(1);
    p = saveRecitation(p, s);
    expect(p.sessions).toHaveLength(1);
    p = saveRecitation(p, session([finding()], "s2"));
    expect(p.difficulties[0].occurrences).toBe(2);
  });
  it("schedules spaced recall and brings a difficult attempt back tomorrow", () => {
    let p = saveRecitation(emptyProgress(), session([finding()]));
    const id = p.difficulties[0].id;
    const now = new Date(2026, 10, 24, 12);
    expect(dueDifficulties(p, now)).toHaveLength(1);
    p = recordRecall(p, id, true, now);
    expect(p.difficulties[0].due).toBe("2026-11-25");
    expect(dueDifficulties(p, now)).toHaveLength(0);
    p = recordRecall(p, id, true, new Date(2026, 10, 25, 12));
    expect(p.difficulties[0].due).toBe("2026-11-28");
    p = recordRecall(p, id, false, new Date(2026, 10, 28, 12));
    expect(p.difficulties[0].due).toBe("2026-11-29");
    expect(p.difficulties[0].successes).toBe(0);
    expect(p.recalls).toHaveLength(3);
  });
  it("resets recall spacing when a confirmed difficulty recurs", () => {
    let p = saveRecitation(emptyProgress(), session([finding()]));
    p = recordRecall(p, p.difficulties[0].id, true, new Date(2026, 10, 24, 12));
    p = saveRecitation(p, session([finding()], "s2"));
    expect(p.difficulties[0].due).toBe("2026-11-24");
    expect(p.difficulties[0].successes).toBe(0);
  });
  it("uses calendar days across month and year boundaries", () => {
    expect(afterDays(1, new Date(2026, 11, 31, 23, 30))).toBe("2027-01-01");
    expect(localDay(new Date(2026, 0, 1, 0, 5))).toBe("2026-01-01");
  });
  it("keeps contextual exercises within surah bounds", () => {
    expect(contextPassage({ surah: 1, ayah: 1 }, 7)).toEqual({
      surah: 1,
      fromAyah: 1,
      toAyah: 2,
    });
    expect(contextPassage({ surah: 1, ayah: 7 }, 7)).toEqual({
      surah: 1,
      fromAyah: 6,
      toAyah: 7,
    });
  });
});

describe("Quran text and passage boundaries", () => {
  const rows = JSON.parse(
    readFileSync("public/quran.json", "utf8"),
  ) as QuranRow[];
  const quran = indexQuran(rows);
  it("bundles all 114 surahs and 6,236 ayahs", () => {
    expect(quran.surahs).toHaveLength(114);
    expect(rows).toHaveLength(6236);
  });
  it("rejects invalid, reversed, and out-of-range passages", () => {
    expect(validPassage(quran, { surah: 1, fromAyah: 1, toAyah: 7 })).toBe(
      true,
    );
    for (const p of [
      { surah: 1, fromAyah: 0, toAyah: 7 },
      { surah: 1, fromAyah: 6, toAyah: 4 },
      { surah: 114, fromAyah: 1, toAyah: 7 },
      { surah: 0, fromAyah: 1, toAyah: 1 },
      { surah: 1, fromAyah: 1.5, toAyah: 7 },
    ])
      expect(validPassage(quran, p)).toBe(false);
  });
  it("keeps display-word indices aligned with the engine reference throughout the Quran", () => {
    const reference = JSON.parse(
      readFileSync("node_modules/@tilawa/core/assets/ref-v3.json", "utf8"),
    );
    const canonical = (text: string) =>
      [...text.normalize("NFD")]
        .map((c) => (c === "\u0654" || c === "\u0655" ? "ء" : c))
        .filter((c) => /[\u0621-\u063A\u0641-\u064A\u0671]/.test(c))
        .join("")
        .replace(/^يصىحبى/, "يصحبى");
    for (const r of reference.ayahs) {
      const row = quran.ayah(r.s, r.a)!;
      expect(row.wordRanges.length, `Word count at ${r.s}:${r.a}`).toBe(
        r.w.length,
      );
      row.wordRanges.forEach(([start, end], i) =>
        expect(
          canonical(row.text_uthmani.slice(start, end)),
          `Word ${i + 1} at ${r.s}:${r.a}`,
        ).toBe(canonical(r.w[i])),
      );
    }
  });
});
