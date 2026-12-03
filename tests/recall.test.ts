import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import type { EngineEvent } from "@tilawa/core";
import { indexQuran } from "../src/lib/quran";
import {
  RecallTracker,
  summarize,
  statusOf,
  captureProblem,
} from "../src/memorize/recall";
import { makeCheck } from "../src/memorize/history";
const quran = indexQuran(JSON.parse(readFileSync("public/quran.json", "utf8")));
const newTracker = () =>
  new RecallTracker(quran, { surah: 112, fromAyah: 1, toAyah: 4 });
const verify = (t: RecallTracker, ...numbers: number[]) =>
  t.applyAudit({
    words: numbers.map((word) => ({
      surah: 112,
      ayah: 1,
      word,
      status: "supported",
      observed: "test evidence",
      confidence: 1,
    })),
  });
const position = (word: number, extra = {}) =>
  ({
    type: "position",
    state: "locked",
    timeMs: 100,
    expected: { surah: 112, ayah: 1, word: 4 },
    observed: [
      {
        word: { surah: 112, ayah: 1, word },
        confidence: 0.95,
        span: {
          start: { surah: 112, ayah: 1, word: 1 },
          end: { surah: 112, ayah: 1, word },
        },
      },
    ],
    ...extra,
  }) as EngineEvent;
const issue = (state = "confirmed", occurrence = 1) =>
  ({
    type: "checker",
    id: "slip",
    state,
    occurrence,
    errorClass: "wrong_word",
    location: { surah: 112, ayah: 1, word: 2 },
    timeMs: 100,
    confidence: 0.95,
  }) as EngineEvent;
describe("honest hidden-word recall", () => {
  it("withdraws an earlier green reveal when closed current evidence no longer verifies it", () => {
    const t = newTracker();
    const word = {
      surah: 112,
      ayah: 1,
      word: 1,
      status: "supported" as const,
      observed: "test",
      confidence: 1,
      startMs: 100,
      endMs: 300,
    };
    t.previewAudit({ settledThroughMs: 400, words: [word] });
    expect(t.snapshot.words[0].revealed).toBe(true);
    t.previewAudit({
      settledThroughMs: 500,
      words: [{ ...word, status: "uncertain", endMs: 900 }],
    });
    expect(t.snapshot.words[0].revealed).toBe(true);
    t.previewAudit({
      settledThroughMs: 1000,
      words: [{ ...word, status: "uncertain", endMs: 900 }],
    });
    expect(t.snapshot.words[0].revealed).toBe(false);
    expect(t.snapshot.words[0].seen).toBe(true);
  });
  it("clears a stale outside-selection notice on a verified return to the same visible word", () => {
    const t = new RecallTracker(quran, { surah: 107, fromAyah: 5, toAyah: 5 });
    const event = (ayah: number, word: number, timeMs: number) =>
      ({
        type: "position",
        state: "locked",
        timeMs,
        observed: [
          {
            word: { surah: 107, ayah, word },
            confidence: 1,
            cost: 0,
            per: 0,
            span: {
              start: { surah: 107, ayah, word: 1 },
              end: { surah: 107, ayah, word },
            },
          },
        ],
      }) as EngineEvent;
    t.accept(event(5, 4, 1000), 1000);
    t.accept(event(7, 2, 2000), 2000);
    expect(t.snapshot.navigation?.kind).toBe("outside-selection");
    t.previewAudit({
      settledThroughMs: 3500,
      words: [
        {
          surah: 107,
          ayah: 5,
          word: 4,
          status: "supported",
          observed: "test",
          confidence: 1,
          startMs: 3000,
          endMs: 3400,
        },
      ],
    });
    t.accept(event(5, 4, 3500), 3500);
    expect(t.snapshot.navigation).toBeUndefined();
    expect(t.snapshot.tracking).toBe("locked");
    expect(t.snapshot.issues[0].recoveredAtMs).toBeUndefined();
  });
  it("records the actual skipped ayah even if a preview already moved the visible cursor", () => {
    const t = newTracker();
    t.accept(position(4), 100);
    t.snapshot.cursor = 9; // View caught up before the confirming position.
    const word = { surah: 112, ayah: 3, word: 4 };
    t.accept(
      position(4, {
        timeMs: 1000,
        observed: [
          {
            word,
            confidence: 1,
            cost: 0,
            per: 0,
            span: { start: { ...word, word: 1 }, end: word },
          },
        ],
      }),
      1000,
    );
    expect(t.snapshot.issues.find((i) => i.skippedAyahs)?.skippedAyahs).toEqual(
      [2],
    );
  });
  it("does not mark an independently verified intervening ayah as skipped", () => {
    const t = newTracker();
    t.accept(position(4), 100);
    t.previewAudit({
      throughMs: 900,
      settledThroughMs: 900,
      words: [1, 2].map((word) => ({
        surah: 112,
        ayah: 2,
        word,
        status: "supported",
        observed: "",
        confidence: 1,
        startMs: 500,
        endMs: 800,
      })),
    });
    const word = { surah: 112, ayah: 3, word: 4 };
    t.accept(
      position(4, {
        timeMs: 1000,
        observed: [
          {
            word,
            confidence: 1,
            cost: 0,
            per: 0,
            span: { start: { ...word, word: 1 }, end: word },
          },
        ],
      }),
      1000,
    );
    expect(t.snapshot.issues.some((i) => i.skippedAyahs?.includes(2))).toBe(
      false,
    );
  });
  it("keeps the skipped-ayah issue until the whole skipped ayah is verified on retry", () => {
    const t = newTracker();
    t.accept(position(4), 100);
    const word = { surah: 112, ayah: 3, word: 4 };
    t.accept(
      position(4, {
        timeMs: 1000,
        observed: [
          {
            word,
            confidence: 1,
            cost: 0,
            per: 0,
            span: { start: { ...word, word: 1 }, end: word },
          },
        ],
      }),
      1000,
    );
    const audit = (count: number) => ({
      throughMs: 3000,
      settledThroughMs: 3000,
      words: Array.from({ length: count }, (_, i) => ({
        surah: 112,
        ayah: 2,
        word: i + 1,
        status: "supported" as const,
        observed: "",
        confidence: 1,
        startMs: 2000,
        endMs: 2500 + i,
      })),
    });
    t.previewAudit(audit(1));
    const issue = t.snapshot.issues.find((i) => i.skippedAyahs)!;
    expect(issue.recoveredAtMs).toBeUndefined();
    t.previewAudit(audit(2));
    expect(issue.recoveredAtMs).toBeGreaterThan(1000);
  });
  it("clears each verified ayah from a multi-ayah skip independently", () => {
    const t = newTracker();
    t.accept(position(4), 100);
    const word = { surah: 112, ayah: 4, word: 4 };
    t.accept(
      position(4, {
        timeMs: 1000,
        observed: [
          {
            word,
            confidence: 1,
            cost: 0,
            per: 0,
            span: { start: { ...word, word: 1 }, end: word },
          },
        ],
      }),
      1000,
    );
    const remaining = () =>
      t.snapshot.issues
        .filter((i) => i.recoveredAtMs === undefined)
        .flatMap((i) => i.skippedAyahs ?? []);
    expect(remaining()).toEqual([2, 3]);
    const hear = (ayah: number, n: number, startMs: number) =>
      t.applyAudit({
        words: Array.from({ length: n }, (_, j) => ({
          surah: 112,
          ayah,
          word: j + 1,
          status: "supported",
          confidence: 1,
          observed: "test",
          startMs,
          endMs: startMs + 200,
        })),
      });
    hear(2, 2, 900);
    hear(2, 1, 1600);
    expect(remaining()).toEqual([2, 3]);
    hear(2, 2, 2000);
    expect(remaining()).toEqual([3]);
    hear(3, 4, 3000);
    expect(remaining()).toEqual([]);
  });
  it("flags a confident different-surah jump and retains it after returning", () => {
    const t = newTracker();
    t.accept(position(4), 100);
    const word = { surah: 113, ayah: 1, word: 4 };
    t.accept(
      position(4, {
        timeMs: 400,
        observed: [
          {
            word,
            span: { start: { ...word, word: 1 }, end: word },
            cost: 0,
            per: 0,
            confidence: 1,
          },
        ],
      }),
      400,
    );
    expect(t.snapshot.tracking).toBe("wrong-passage");
    expect(t.snapshot.cursor).toBe(3);
    expect(t.snapshot.issues[0]).toMatchObject({
      source: "sequence",
      detected: word,
    });
    t.accept(position(2), 600);
    expect(t.snapshot.issues[0].event.state).toBe("resolved");
    expect(t.snapshot.issues[0].verdict).toBeUndefined();
  });
  it("flags a distant jump inside a long selection without penalizing ambiguity", () => {
    const t = new RecallTracker(quran, { surah: 2, fromAyah: 1, toAyah: 30 });
    const word = { surah: 2, ayah: 20, word: 4 };
    const e = position(4, {
      observed: [
        {
          word,
          span: { start: { ...word, word: 1 }, end: word },
          cost: 0,
          per: 0,
          confidence: 1,
        },
      ],
    });
    t.accept({ ...e, state: "ambiguous" } as EngineEvent, 100);
    expect(t.snapshot.issues).toHaveLength(0);
    t.accept(e, 200);
    expect(t.snapshot.issues[0].source).toBe("sequence");
    expect(summarize(t.snapshot).unaided).toBe(0);
    expect(t.snapshot.words[t.snapshot.cursor]).toMatchObject(word);
    expect(t.snapshot.navigation).toMatchObject({
      kind: "jump",
      detected: word,
    });
  });
  it("follows a distant return in the selected surah while retaining the sequence issue", () => {
    const t = new RecallTracker(quran, { surah: 107, fromAyah: 1, toAyah: 7 });
    const jump = (ayah: number, timeMs: number) =>
      position(3, {
        timeMs,
        observed: [
          {
            word: { surah: 107, ayah, word: 3 },
            span: {
              start: { surah: 107, ayah, word: 1 },
              end: { surah: 107, ayah, word: 3 },
            },
            confidence: 1,
            cost: 0,
            per: 0,
          },
        ],
      });
    t.accept(jump(6, 1000), 1000);
    t.accept(jump(2, 2000), 2000);
    expect(t.snapshot.words[t.snapshot.cursor].ayah).toBe(2);
    expect(t.snapshot.tracking).toBe("locked");
    expect(t.snapshot.navigation).toMatchObject({
      kind: "jump",
      from: { ayah: 6 },
      detected: { ayah: 2 },
    });
    expect(t.snapshot.issues).toHaveLength(2);
    expect(summarize(t.snapshot).percent).toBeNull();
  });
  it("identifies an ayah outside the selected range without expanding the check", () => {
    const t = new RecallTracker(quran, { surah: 107, fromAyah: 1, toAyah: 2 });
    t.accept(
      position(3, {
        observed: [
          {
            word: { surah: 107, ayah: 6, word: 3 },
            span: {
              start: { surah: 107, ayah: 6, word: 1 },
              end: { surah: 107, ayah: 6, word: 3 },
            },
            confidence: 1,
            cost: 0,
            per: 0,
          },
        ],
      }),
      100,
    );
    expect(t.snapshot.cursor).toBe(-1);
    expect(t.snapshot.navigation).toMatchObject({
      kind: "outside-selection",
      detected: { ayah: 6 },
    });
    expect(t.snapshot.words.some((w) => w.seen)).toBe(false);
  });
  it("waits for continuation before accepting a noisy first word in another ayah", () => {
    const t = newTracker();
    t.accept(position(4), 100);
    const next = (ayah: number, word: number) =>
      position(word, {
        timeMs: 200,
        observed: [
          {
            word: { surah: 112, ayah, word },
            confidence: 0.5,
            cost: 0.1,
            per: 0.1,
          },
        ],
      });
    t.accept(next(2, 1), 200);
    expect(t.snapshot.cursor).toBe(3);
    expect(t.snapshot.words[4].seen).toBe(false);
    t.accept(next(2, 2), 300);
    expect(t.snapshot.cursor).toBe(5);
    expect(t.snapshot.words[4].seen).toBe(true);
    t.accept(next(4, 1), 400);
    t.accept(position(2), 500);
    expect(t.snapshot.cursor).toBe(1);
    expect(
      t.snapshot.words.find((w) => w.ayah === 4 && w.word === 1)!.seen,
    ).toBe(false);
  });
  it("follows a repeat from ayah three to one, re-hiding future words without erasing history", () => {
    const t = newTracker();
    t.hint();
    t.accept(
      position(2, {
        observed: [{ word: { surah: 112, ayah: 2, word: 2 }, confidence: 1 }],
      }),
      50,
    );
    t.accept(
      position(3, {
        observed: [{ word: { surah: 112, ayah: 3, word: 4 }, confidence: 1 }],
      }),
      100,
    );
    const furthest = t.snapshot.cursor;
    t.accept(position(2), 200);
    expect(t.snapshot.cursor).toBe(1);
    expect(t.snapshot.words[furthest].seen).toBe(true);
    expect(t.snapshot.words[furthest].revealed).toBe(false);
    expect(t.snapshot.words[0].hinted).toBe(true);
    expect(t.snapshot.words[0].revealed).toBe(false);
    expect(t.hint()?.word).toBe(3);
    expect(summarize(t.snapshot).hint).toBe(2);
  });
  it("counts unassessed words in the percentage denominator", () => {
    const t = newTracker();
    t.accept(position(3), 100);
    verify(t, 3);
    expect(summarize(t.snapshot)).toMatchObject({
      percent: 6,
      total: 15,
      unaided: 1,
    });
    t.accept(issue(), 200);
    expect(summarize(t.snapshot).percent).toBeNull();
  });
  it("accepts SDK-locked positions below the old 0.8 cutoff without filling gaps", () => {
    for (const confidence of [0.12, 0.35, 0.65, 0.79]) {
      const t = newTracker();
      const event = position(3);
      if (event.type === "position") event.observed[0].confidence = confidence;
      t.accept(event, 100);
      expect(summarize(t.snapshot).assessed).toBe(0);
      expect(t.snapshot.cursor).toBe(2);
      expect(t.snapshot.words.slice(0, 2).some((w) => w.seen)).toBe(false);
    }
  });
  it("rejects nonpositive or invalid alignment scores even if marked locked", () => {
    for (const confidence of [0, -1, NaN, Infinity, 1.1]) {
      const t = newTracker();
      const event = position(3);
      if (event.type === "position") event.observed[0].confidence = confidence;
      t.accept(event, 100);
      expect(summarize(t.snapshot).assessed).toBe(0);
    }
  });
  it("distinguishes absent audio, quiet audio, unmatched speech and capture errors", () => {
    const t = newTracker();
    expect(captureProblem(t.snapshot)).toContain("did not deliver audio");
    t.audio(-90);
    expect(captureProblem(t.snapshot)).toContain("too quiet");
    t.audio(-25);
    expect(captureProblem(t.snapshot)).toContain("could not match");
    t.accept(position(3), 100);
    expect(captureProblem(t.snapshot)).toBeNull();
    t.snapshot.diagnostics!.error = "Capture stopped unexpectedly.";
    expect(captureProblem(t.snapshot)).toBe("Capture stopped unexpectedly.");
  });
  const exactSpan = (per = 0, cost = 0) => {
    const event = position(4);
    if (event.type === "position")
      Object.assign(event.observed[0], { per, cost });
    return event;
  };
  it("recovers Al-Ikhlaas opening words from an exact locked alignment", () => {
    const t = newTracker();
    t.accept(exactSpan(), 2400);
    expect(t.snapshot.words.slice(0, 4).every((w) => w.seen)).toBe(true);
    expect(t.snapshot.words[4].seen).toBe(false);
    expect(summarize(t.snapshot).unaided).toBe(0);
  });
  it("does not fill a span with phoneme edits, weighted errors or checker issues", () => {
    for (const event of [exactSpan(0.1), exactSpan(0, 0.1)]) {
      const t = newTracker();
      t.accept(event, 100);
      expect(t.snapshot.words.slice(0, 4).map((w) => w.seen)).toEqual([
        false,
        false,
        false,
        true,
      ]);
    }
    const t = newTracker();
    t.accept(issue(), 50);
    t.accept(exactSpan(), 100);
    expect(t.snapshot.words.slice(0, 3).every((w) => !w.seen)).toBe(true);
  });
  it("never expands beyond the observed span, even when the start was skipped", () => {
    const t = newTracker();
    const e = exactSpan();
    if (e.type === "position") e.observed[0].span.start.word = 3;
    t.accept(e, 100);
    expect(t.snapshot.words.slice(0, 4).map((w) => w.seen)).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });
  it("keeps hinted words hinted after an exact span and ignores relocated spans", () => {
    const t = newTracker();
    t.hint();
    t.accept({ ...exactSpan(), relocated: {} } as EngineEvent, 100);
    expect(t.snapshot.words.some((w) => w.seen)).toBe(false);
    t.accept(exactSpan(), 200);
    expect(summarize(t.snapshot)).toMatchObject({ hint: 1, unaided: 0 });
  });
  it("reveals only explicitly observed words, never predicted or skipped words", () => {
    const t = newTracker();
    t.accept(position(3), 1200, 400);
    expect(t.snapshot.words.slice(0, 4).map((w) => w.seen)).toEqual([
      false,
      false,
      true,
      false,
    ]);
    expect(summarize(t.snapshot)).toMatchObject({
      unaided: 0,
      assessed: 0,
      percent: null,
      total: 15,
      unassessed: 15,
    });
  });
  it("keeps ambiguity, holds, invalid references and weak confidence hidden", () => {
    const t = newTracker();
    for (const p of [
      position(2, { state: "ambiguous" }),
      position(2, { spanHold: true }),
      position(2, { hold: "start" }),
      position(2, { relocated: {} }),
      position(99),
      position(2, {
        observed: [{ word: { surah: 1, ayah: 1, word: 2 }, confidence: 1 }],
      }),
      position(2, {
        observed: [{ word: { surah: 112, ayah: 1, word: 2 }, confidence: NaN }],
      }),
    ])
      t.accept(p, 100);
    expect(summarize(t.snapshot).assessed).toBe(0);
    expect(summarize(t.snapshot).percent).toBeNull();
  });
  it("keeps hints sticky through repetition and advances hints one word at a time", () => {
    const t = newTracker();
    t.hint();
    t.hint();
    t.accept(position(1), 100);
    t.accept(position(2), 200);
    t.accept(position(3), 300);
    verify(t, 1, 2, 3);
    expect(summarize(t.snapshot)).toMatchObject({
      hint: 2,
      unaided: 1,
      percent: 6,
    });
    expect(t.snapshot.words[3].seen).toBe(false);
  });
  it("does not reveal a word while the checker already suspects a slip there", () => {
    const t = newTracker();
    t.accept(issue("suspected"), 100);
    t.accept(position(2), 200);
    expect(t.snapshot.words[1].seen).toBe(false);
    t.accept(issue("resolved"), 300);
    t.accept(position(2), 400);
    expect(t.snapshot.words[1].seen).toBe(true);
    expect(statusOf(t.snapshot.words[1], t.snapshot.issues)).toBe("unclear");
  });
  it("requires review, distinguishes self-correction, and preserves earlier occurrences", () => {
    const t = newTracker();
    t.accept(position(2), 100);
    verify(t, 2);
    t.accept(issue(), 200);
    t.accept(issue("resolved"), 300);
    expect(summarize(t.snapshot)).toMatchObject({
      unclear: 1,
      unaided: 0,
      percent: null,
    });
    t.snapshot.issues[0].verdict = "corrected";
    t.accept(issue("confirmed", 2), 400);
    t.snapshot.issues[1].verdict = "misheard";
    expect(t.snapshot.issues).toHaveLength(2);
    expect(summarize(t.snapshot)).toMatchObject({ corrected: 1, unaided: 0 });
    t.snapshot.issues[0].verdict = "misheard";
    expect(summarize(t.snapshot).unaided).toBe(1);
  });
  it("a dismissed warning cannot manufacture positive evidence", () => {
    const t = newTracker();
    t.accept(issue(), 200);
    t.snapshot.issues[0].verdict = "misheard";
    expect(summarize(t.snapshot)).toMatchObject({ unaided: 0, assessed: 0 });
  });
  it("saves a detached, reviewable check with exact practice ayahs and no audio", () => {
    const t = newTracker();
    t.hint();
    const saved = makeCheck(t.snapshot, "one");
    t.hint();
    expect(saved.snapshot.words[1].hinted).toBe(false);
    expect(saved.practiceAyahs).toEqual([1, 2, 3, 4]);
    expect(saved.summary.hint).toBe(1);
  });
});
