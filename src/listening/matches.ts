import type { EngineEvent } from "@tilawa/core";
import type { Passage } from "../lib/quran";
import counts from "../lib/surah-counts.json";

/** Only observed, confident, locked positions count as possible listening matches.
 * Confirmation still belongs to the user. Repetitions never inflate confidence.
 */
export class PassageMatches {
  private words = new Map<string, Set<number>>();
  private order: string[] = [];
  constructor(private wordCount: (s: number, a: number) => number) {}
  accept(event: EngineEvent): Passage[] {
    if (
      event.type !== "position" ||
      event.state !== "locked" ||
      event.spanHold ||
      event.hold ||
      event.relocated
    )
      return this.passages();
    const candidate = event.observed[0];
    if (
      !candidate ||
      !Number.isFinite(candidate.confidence) ||
      candidate.confidence < 0.7 ||
      candidate.confidence > 1
    )
      return this.passages();
    const { surah, ayah, word } = candidate.word;
    const count = this.wordCount(surah, ayah);
    if (
      !Number.isInteger(surah) ||
      !Number.isInteger(ayah) ||
      !Number.isInteger(word) ||
      ayah < 1 ||
      ayah > (counts[surah - 1] ?? 0) ||
      word < 1 ||
      word > count
    )
      return this.passages();
    const key = `${surah}:${ayah}`;
    const observed = this.words.get(key) ?? new Set<number>();
    observed.add(word);
    this.words.set(key, observed);
    // Two different words for ordinary ayahs; a one-word ayah needs its actual word.
    if (observed.size >= Math.min(2, count) && !this.order.includes(key))
      this.order.push(key);
    return this.passages();
  }
  passages(): Passage[] {
    const passages: Passage[] = [];
    for (const key of this.order) {
      const [surah, ayah] = key.split(":").map(Number);
      const last = passages.at(-1);
      if (last && last.surah === surah && last.toAyah + 1 === ayah)
        last.toAyah = ayah;
      else passages.push({ surah, fromAyah: ayah, toAyah: ayah });
    }
    return passages;
  }
}
