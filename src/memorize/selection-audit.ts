import type { DecodedPhoneme, PositionEvent } from "@tilawa/core";
import { auditWithRepeats, type AuditWord } from "./audit";

export function auditSelection(
  selected: AuditWord[],
  raw: DecodedPhoneme[],
  positions: PositionEvent[],
  prefixes: string[] = [],
  surahWords: AuditWord[] = selected,
  latestOnly = false,
) {
  const ayahs = new Set(selected.map((w) => w.ayah));
  const surah = selected[0]?.surah;
  // Include independently located neighbouring speech in the alignment. Without
  // its reference, every phoneme after a one-ayah retry is charged to its tail.
  // This adds competing reference words, never correctness credit or free audio.
  for (const e of positions) {
    const c = e.observed[0];
    if (
      e.state !== "locked" ||
      e.hold ||
      e.spanHold ||
      e.relocated ||
      !c ||
      c.word.surah !== surah ||
      !Number.isFinite(c.confidence) ||
      c.confidence < 0.8 ||
      c.confidence > 1 ||
      c.cost !== 0 ||
      c.per !== 0 ||
      !c.span ||
      c.span.start.surah !== surah ||
      c.span.start.ayah !== c.word.ayah
    )
      continue;
    const count = surahWords.filter((w) => w.ayah === c.word.ayah).length;
    if (
      c.word.word - c.span.start.word >= 2 ||
      (count === 2 && c.span.start.word === 1 && c.word.word === 2)
    )
      ayahs.add(c.word.ayah);
  }
  const context = surahWords.filter(
    (w) => w.surah === surah && ayahs.has(w.ayah),
  );
  const keys = new Set(selected.map((w) => `${w.surah}:${w.ayah}:${w.word}`));
  const audit = auditWithRepeats(
    context,
    raw,
    positions,
    prefixes,
    40,
    latestOnly,
  );
  return {
    ...audit,
    words: audit.words.filter((w) =>
      keys.has(`${w.surah}:${w.ayah}:${w.word}`),
    ),
  };
}
