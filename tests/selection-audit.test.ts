import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import type { DecodedPhoneme, PositionEvent } from "@tilawa/core";
import type { AuditWord } from "../src/memorize/audit";
import { auditSelection } from "../src/memorize/selection-audit";
const surahWords: AuditWord[] = JSON.parse(
  readFileSync("public/verification/107.json", "utf8"),
).words;
const selected = surahWords.filter((w) => w.ayah === 5);
function sample(ayahs: number[], wrongAttempt = -1) {
  const raw: DecodedPhoneme[] = [],
    positions: PositionEvent[] = [];
  let offset = 0;
  for (const [attempt, ayah] of ayahs.entries()) {
    const startFrame = offset;
    const words = surahWords.filter((w) => w.ayah === ayah);
    const text = words.map((w) => w.forms[0]).join("|");
    const spoken =
      attempt === wrongAttempt
        ? text.replace(words.at(-1)!.forms[0], "قAعiمUن")
        : text;
    raw.push(
      ...Array.from(spoken + "|", (p, i) => ({
        p,
        conf: 0.95,
        start: offset + i,
        end: offset + i + 1,
      })),
    );
    offset += spoken.length + 2;
    raw.push(
      Object.assign(
        { p: "|", conf: 1, start: offset, end: offset },
        { contextBoundary: true },
      ),
    );
    const word = {
      surah: 107,
      ayah,
      word: attempt === wrongAttempt ? 3 : words.length,
    };
    // A real locator would only anchor the exact opening phrase in a wrong attempt.
    positions.push({
      type: "position",
      v: 1,
      referenceVersion: "ref-v3",
      timeMs:
        (attempt === wrongAttempt
          ? startFrame +
            words
              .slice(0, 3)
              .map((w) => w.forms[0])
              .join("|").length
          : offset) * 40,
      state: "locked",
      expected: null,
      observed: [
        {
          word,
          confidence: 0.95,
          cost: 0,
          per: 0,
          span: { start: { ...word, word: 1 }, end: word },
        },
      ],
    });
    offset += 10;
  }
  return { raw, positions };
}
it("keeps a correct ayah 5 intact when the reader continues into 6 and 7", () => {
  const { raw, positions } = sample([5, 6, 7]);
  const result = auditSelection(selected, raw, positions, [], surahWords);
  expect(result.words).toHaveLength(5);
  expect(result.words.map((w) => w.status)).toEqual(Array(5).fill("supported"));
  expect(result.words.every((w) => (w.endMs ?? 0) < positions[0].timeMs)).toBe(
    true,
  );
});
it("does not credit shared opening words in ayah 6 as a recitation of ayah 5", () => {
  const { raw, positions } = sample([6, 7]);
  expect(
    auditSelection(selected, raw, positions, [], surahWords).words.some(
      (w) => w.status === "supported",
    ),
  ).toBe(false);
});
it("separates returns and retains the latest failed target attempt", () => {
  const { raw, positions } = sample([5, 6, 7, 5], 3);
  const result = auditSelection(selected, raw, positions, [], surahWords);
  expect(result.words.at(-1)?.status).toBe("uncertain");
  expect(result.words[0].status).toBe("supported");
  expect(result.words[0].attempts).toHaveLength(2);
});
it("verifies a later correct target after a failed attempt and other ayahs", () => {
  const { raw, positions } = sample([5, 6, 7, 5], 0);
  const result = auditSelection(selected, raw, positions, [], surahWords);
  expect(result.words.every((w) => w.status === "supported")).toBe(true);
  expect(result.words.at(-1)?.attempts?.[0].status).toBe("uncertain");
});
