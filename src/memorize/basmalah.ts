import type { DecodedPhoneme } from "@tilawa/core";
import type { AuditWord } from "./audit";

export interface BasmalahProgress {
  heardWords: number[];
  complete: boolean;
  prefixComplete: boolean;
  pending: boolean;
  endMs: number;
}

/** Recognize the introduction from actual phonemes; it supplies no ayah credit. */
export function inspectBasmalah(
  raw: DecodedPhoneme[],
  words: AuditWord[],
): BasmalahProgress | undefined {
  if (words.length !== 4) return;
  const phones = raw.filter((p) => p.p !== "|");
  const text = phones.map((p) => p.p).join("");
  if (!text) return;
  let best: BasmalahProgress | undefined;
  let bestWords = -1,
    bestEnd = -1;
  const visit = (word: number, offset: number, heardWords: number[]) => {
    const remaining = text.slice(offset);
    const pending =
      word < 4 &&
      (remaining === "" ||
        words[word].forms.some((f) => f.startsWith(remaining)));
    if (word > bestWords || (word === bestWords && offset > bestEnd)) {
      bestWords = word;
      bestEnd = offset;
      best = {
        heardWords,
        complete: word === 4 && heardWords.length === 4,
        prefixComplete: word === 4,
        pending,
        endMs: (phones[offset - 1]?.end ?? 0) * 40,
      };
    }
    if (word === 4) return;
    for (const form of words[word].forms.filter(Boolean)) {
      if (!text.startsWith(form, offset)) continue;
      const segment = phones.slice(offset, offset + form.length);
      const clear =
        segment.every(
          (p) => Number.isFinite(p.conf) && p.conf >= 0.5 && p.conf <= 1,
        ) &&
        segment.reduce((sum, p) => sum + p.conf, 0) / segment.length >= 0.8;
      visit(
        word + 1,
        offset + form.length,
        clear ? [...heardWords, word + 1] : heardWords,
      );
    }
  };
  visit(0, 0, []);
  return bestWords > 0 || best?.pending ? best : undefined;
}
