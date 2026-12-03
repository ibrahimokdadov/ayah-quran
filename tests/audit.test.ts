import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  auditRecitation,
  auditWithRepeats,
  type AuditWord,
} from "../src/memorize/audit";
import { RecallTracker, summarize } from "../src/memorize/recall";
import { indexQuran } from "../src/lib/quran";
const words: AuditWord[] = JSON.parse(
  readFileSync("public/verification/112.json", "utf8"),
).words.filter((w: AuditWord) => w.ayah === 1);
const phones = (text: string, conf = 0.95) =>
  Array.from(text, (p, i) => ({ p, conf, start: i, end: i }));
const correct = words.map((w) => w.forms[0]).join("|");
describe("speech verification separate from position following", () => {
  it("requires exact phonetic evidence for every credited word", () => {
    const result = auditRecitation(words, phones(correct));
    expect(result.words.map((w) => w.status)).toEqual([
      "supported",
      "supported",
      "supported",
      "supported",
    ]);
  });
  it("catches an absent opening word instead of silently starting at the next word", () => {
    const result = auditRecitation(
      words,
      phones(
        words
          .slice(1)
          .map((w) => w.forms[0])
          .join("|"),
      ),
    );
    expect(result.words[0].status).toBe("omitted");
    expect(result.words.slice(1).every((w) => w.status === "supported")).toBe(
      true,
    );
  });
  it("never credits omitted or substituted words and keeps low-confidence speech uncertain", () => {
    const omitted = auditRecitation(
      words,
      phones([words[0], words[1], words[3]].map((w) => w.forms[0]).join("|")),
    );
    expect(omitted.words[2].status).toBe("omitted");
    const wrong = auditRecitation(
      words,
      phones(correct.replace(words[1].forms[0], words[3].forms[0])),
    );
    expect(wrong.words[1].status).not.toBe("supported");
    expect(
      auditRecitation(words, phones(correct, 0.4)).words.some(
        (w) => w.status === "supported",
      ),
    ).toBe(false);
    expect(
      auditRecitation(words, []).words.every((w) => w.status === "unassessed"),
    ).toBe(true);
  });
  it("does not treat an unrecited tail as an omission", () => {
    const result = auditRecitation(words, phones(words[0].forms[0]));
    expect(result.words[0].status).toBe("supported");
    expect(result.words.slice(1).every((w) => w.status === "unassessed")).toBe(
      true,
    );
  });
  it("does not discard a wrong spoken prefix and return full credit", () => {
    const result = auditRecitation(words, phones("بiسm" + correct));
    expect(result.words[0].status).toBe("uncertain");
  });
  it("reveals supported opening words before location lock without grading them", () => {
    const quran = indexQuran(
      JSON.parse(readFileSync("public/quran.json", "utf8")),
    );
    const t = new RecallTracker(quran, { surah: 112, fromAyah: 1, toAyah: 1 });
    t.previewAudit(auditRecitation(words, phones(words[0].forms[0])));
    expect(t.snapshot.words.map((w) => w.revealed)).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect(summarize(t.snapshot).percent).toBeNull();
    const missing = new RecallTracker(quran, {
      surah: 112,
      fromAyah: 1,
      toAyah: 1,
    });
    missing.previewAudit(
      auditRecitation(
        words,
        phones(
          words
            .slice(1)
            .map((w) => w.forms[0])
            .join(""),
        ),
      ),
    );
    expect(missing.snapshot.words[0].revealed).toBe(false);
  });
  it("a locked word alone earns no correctness credit; final verification is required", () => {
    const quran = indexQuran(
      JSON.parse(readFileSync("public/quran.json", "utf8")),
    );
    const t = new RecallTracker(quran, { surah: 112, fromAyah: 1, toAyah: 1 });
    t.accept(
      {
        type: "position",
        v: 1,
        referenceVersion: "ref-v3",
        timeMs: 100,
        state: "locked",
        expected: null,
        observed: [
          {
            word: { surah: 112, ayah: 1, word: 4 },
            span: {
              start: { surah: 112, ayah: 1, word: 1 },
              end: { surah: 112, ayah: 1, word: 4 },
            },
            confidence: 1,
            cost: 0,
            per: 0,
          },
        ],
      },
      100,
    );
    expect(summarize(t.snapshot).percent).toBeNull();
    t.applyAudit(auditRecitation(words, phones(correct)));
    expect(summarize(t.snapshot).percent).toBe(100);
    const failed = new RecallTracker(quran, {
      surah: 112,
      fromAyah: 1,
      toAyah: 1,
    });
    failed.applyAudit(
      auditRecitation(
        words,
        phones(
          words
            .slice(1)
            .map((w) => w.forms[0])
            .join("|"),
        ),
      ),
    );
    expect(summarize(failed.snapshot)).toMatchObject({
      percent: null,
      coverage: 75,
      unclear: 1,
    });
    expect(failed.snapshot.issues[0].event.location.word).toBe(1);
  });
});

it("aligns a confirmed forward jump and distant return without crediting skipped ayahs", () => {
  const passage: AuditWord[] = JSON.parse(
    readFileSync("public/verification/107.json", "utf8"),
  ).words;
  let frame = 0;
  const raw: ReturnType<typeof phones> = [];
  const positions: import("@tilawa/core").PositionEvent[] = [];
  for (const ayah of [1, 6, 2]) {
    const verse = passage.filter((w) => w.ayah === ayah);
    for (const p of verse.map((w) => w.forms[0]).join("|") + "|") {
      raw.push({ p, conf: 0.95, start: frame, end: frame + 1 });
      frame++;
    }
    const word = { surah: 107, ayah, word: verse.length };
    positions.push({
      type: "position",
      v: 1,
      referenceVersion: "ref-v3",
      timeMs: frame * 40,
      state: "locked",
      expected: null,
      observed: [
        {
          word,
          span: { start: { ...word, word: 1 }, end: word },
          confidence: 0.95,
          cost: 0,
          per: 0,
        },
      ],
    });
  }
  const result = auditWithRepeats(passage, raw, positions);
  expect(
    result.words
      .filter((w) => [1, 6, 2].includes(w.ayah))
      .every((w) => w.status === "supported"),
  ).toBe(true);
  expect(
    result.words
      .filter((w) => [3, 4, 5, 7].includes(w.ayah))
      .every((w) => w.status === "unassessed"),
  ).toBe(true);
  const latest = auditWithRepeats(passage, raw, positions, [], 40, true);
  expect(
    latest.words
      .filter((w) => w.status === "supported")
      .every((w) => w.ayah === 2),
  ).toBe(true);
});

it("retains an omitted opening word when auditing a jump", () => {
  const passage: AuditWord[] = JSON.parse(
    readFileSync("public/verification/107.json", "utf8"),
  ).words;
  const first = passage.filter((w) => w.ayah === 1);
  const target = passage.filter((w) => w.ayah === 2);
  const text =
    first
      .slice(1)
      .map((w) => w.forms[0])
      .join("|") +
    "|" +
    target.map((w) => w.forms[0]).join("|") +
    "|";
  const word = { surah: 107, ayah: 2, word: target.length };
  const result = auditWithRepeats(passage, phones(text), [
    {
      type: "position",
      v: 1,
      referenceVersion: "ref-v3",
      timeMs: text.length * 40,
      state: "locked",
      expected: null,
      observed: [
        {
          word,
          span: { start: { ...word, word: 1 }, end: word },
          confidence: 1,
          cost: 0,
          per: 0,
        },
      ],
    },
  ]);
  expect(result.words.find((w) => w.ayah === 1 && w.word === 1)?.status).toBe(
    "omitted",
  );
});

function retryAudit(
  firstText: string,
  secondText: string,
  firstConf = 0.95,
  withPositions = true,
) {
  const raw = phones(firstText).map((p) => ({
    ...p,
    conf: firstConf,
    end: p.start + 1,
  }));
  const split = raw.length + 10;
  raw.push(
    Object.assign(
      { p: "|", conf: 1, start: split, end: split },
      { contextBoundary: true },
    ),
  );
  raw.push(
    ...phones(secondText).map((p) => ({
      ...p,
      start: p.start + split,
      end: p.start + split + 1,
    })),
  );
  const end = split + secondText.length + 10;
  raw.push(
    Object.assign(
      { p: "|", conf: 1, start: end, end },
      { contextBoundary: true },
    ),
  );
  const word = { surah: 112, ayah: 1, word: 4 };
  const events: import("@tilawa/core").PositionEvent[] = [
    split - 10,
    end - 10,
  ].map((frame) => ({
    type: "position",
    v: 1,
    referenceVersion: "ref-v3",
    timeMs: frame * 40,
    state: "locked",
    expected: null,
    observed: [
      {
        word,
        span: { start: { ...word, word: 1 }, end: word },
        confidence: 0.95,
        cost: 0,
        per: 0,
      },
    ],
  }));
  return auditWithRepeats(words, raw, withPositions ? events : []);
}

it("records an omitted opening followed by a verified reread even when both locks end at the same word", () => {
  const missing = words
    .slice(1)
    .map((w) => w.forms[0])
    .join("|");
  const result = retryAudit(missing, correct);
  expect(result.words.every((w) => w.status === "supported")).toBe(true);
  expect(result.words[0].attempts?.map((a) => a.status)).toEqual([
    "omitted",
    "supported",
  ]);
  const t = new RecallTracker(
    indexQuran(JSON.parse(readFileSync("public/quran.json", "utf8"))),
    { surah: 112, fromAyah: 1, toAyah: 1 },
  );
  t.applyAudit(result);
  expect(t.snapshot.issues[0].recoveredAtMs).toBeGreaterThan(0);
  expect(summarize(t.snapshot)).toMatchObject({
    unaided: 3,
    corrected: 1,
    unclear: 0,
    percent: null,
  });
});

it("resolves low-confidence first readings only after a later verified attempt", () => {
  const result = retryAudit(correct, correct, 0.4);
  expect(result.words.every((w) => w.status === "supported")).toBe(true);
  expect(result.words[0].attempts?.map((a) => a.status)).toEqual([
    "uncertain",
    "supported",
  ]);
  const t = new RecallTracker(
    indexQuran(JSON.parse(readFileSync("public/quran.json", "utf8"))),
    { surah: 112, fromAyah: 1, toAyah: 1 },
  );
  t.applyAudit(result);
  expect(summarize(t.snapshot)).toMatchObject({
    corrected: 4,
    unclear: 0,
    percent: null,
  });
  expect(t.snapshot.issues.every((i) => i.recoveredAtMs !== undefined)).toBe(
    true,
  );
});

it("keeps the latest failed retry unverified instead of masking it with an earlier correct attempt", () => {
  const result = retryAudit(
    correct,
    correct.replace(words[1].forms[0], words[3].forms[0]),
  );
  expect(result.words[1].status).toBe("uncertain");
  expect(result.words[1].attempts?.[0].status).toBe("supported");
});

it("recognizes a complete retry even when the failed first attempt produced no position", () => {
  const result = retryAudit(correct, correct, 0.4, false);
  expect(result.words.every((w) => w.status === "supported")).toBe(true);
  expect(
    result.words.every((w) => w.attempts?.[0].status === "uncertain"),
  ).toBe(true);
});

it("does not hide an omitted opening on a later reread that begins at word two", () => {
  const result = retryAudit(
    correct,
    words
      .slice(1)
      .map((w) => w.forms[0])
      .join("|"),
  );
  expect(result.words[0].status).toBe("omitted");
  expect(result.words[0].attempts?.[0].status).toBe("supported");
});

it("verifies an isolated unique-word retry from a closed context without another locator event", () => {
  const missing = words
    .slice(1)
    .map((w) => w.forms[0])
    .join("|");
  const raw = phones(missing).map((p) => ({ ...p, end: p.start + 1 }));
  const split = missing.length + 10;
  raw.push(
    Object.assign(
      { p: "|", conf: 1, start: split, end: split },
      { contextBoundary: true },
    ),
  );
  raw.push(
    ...phones(words[0].forms[0]).map((p) => ({
      ...p,
      start: p.start + split,
      end: p.start + split + 1,
    })),
  );
  const finish = split + words[0].forms[0].length + 10;
  raw.push(
    Object.assign(
      { p: "|", conf: 1, start: finish, end: finish },
      { contextBoundary: true },
    ),
  );
  const word = { surah: 112, ayah: 1, word: 4 };
  const result = auditWithRepeats(words, raw, [
    {
      type: "position",
      v: 1,
      referenceVersion: "ref-v3",
      timeMs: missing.length * 40,
      state: "locked",
      expected: null,
      observed: [
        {
          word,
          span: { start: { ...word, word: 2 }, end: word },
          confidence: 0.95,
          cost: 0,
          per: 0,
        },
      ],
    },
  ]);
  expect(result.words[0].attempts?.map((a) => a.status)).toEqual([
    "omitted",
    "supported",
  ]);
  expect(result.words.every((w) => w.status === "supported")).toBe(true);
});

it("does not turn a pause after the opening word into a missing opening on a new attempt", () => {
  const selected: AuditWord[] = JSON.parse(
    readFileSync("public/verification/107.json", "utf8"),
  ).words.filter((w: AuditWord) => w.ayah === 5);
  const first = selected[0].forms[0],
    rest = selected
      .slice(1)
      .map((w) => w.forms[0])
      .join("|");
  const raw = phones(first + "|").map((p) => ({ ...p, end: p.start + 1 }));
  const split = first.length + 10;
  raw.push(
    Object.assign(
      { p: "|", conf: 1, start: split, end: split },
      { contextBoundary: true },
    ),
  );
  raw.push(
    ...phones(rest + "|").map((p) => ({
      ...p,
      start: p.start + split,
      end: p.start + split + 1,
    })),
  );
  const finish = split + rest.length + 10;
  raw.push(
    Object.assign(
      { p: "|", conf: 1, start: finish, end: finish },
      { contextBoundary: true },
    ),
  );
  const result = auditWithRepeats(selected, raw, []);
  expect(result.words.map((w) => w.status)).toEqual(Array(5).fill("supported"));
});
