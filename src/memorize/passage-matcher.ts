import type { DecodedPhoneme, PositionEvent } from "@tilawa/core";
import type { AuditWord } from "./audit";

export type PhraseRow = [string, number, number, number, number];
/** Exact phrase lookup independent of the SDK's local position guesses.
 * Unique global three-word phrases take priority. The selected surah also
 * supplies unambiguous three-word phrases and complete two-word ayahs.
 * This supplies location evidence only; correctness requires the word audit.
 */
export class PassageMatcher {
  private index: Map<string, PhraseRow>;
  private processed = 0;
  private latest?: { event: PositionEvent; end: number };
  private maxLength: number;
  constructor(rows: PhraseRow[], surahWords: AuditWord[] = []) {
    // The selected surah supplies context for phrases that repeat elsewhere.
    // A whole two-word ayah can locate short verses; a single word never can.
    const local = new Map<string, PhraseRow | null>();
    const counts = new Map<number, number>();
    for (const w of surahWords)
      counts.set(w.ayah, (counts.get(w.ayah) ?? 0) + 1);
    for (let i = 0; i < surahWords.length; i++) {
      const first = surahWords[i];
      const length = counts.get(first.ayah) === 2 && first.word === 1 ? 2 : 3;
      const phrase = surahWords.slice(i, i + length);
      if (phrase.length !== length || phrase.some((w) => w.ayah !== first.ayah))
        continue;
      let forms = [""];
      for (const w of phrase)
        forms = forms.flatMap((prefix) =>
          w.forms.filter(Boolean).map((f) => prefix + f),
        );
      for (const form of new Set(forms)) {
        const row: PhraseRow = [
          form,
          first.surah,
          first.ayah,
          first.word,
          phrase.at(-1)!.word,
        ];
        const existing = local.get(form);
        if (existing === undefined) local.set(form, row);
        else if (
          existing &&
          existing.slice(1).join(":") !== row.slice(1).join(":")
        )
          local.set(form, null);
      }
    }
    this.index = new Map(
      [...local].flatMap(([p, row]) => (row ? [[p, row] as const] : [])),
    );
    // A unique Quran-wide phrase takes precedence over a contextual match.
    for (const row of rows) this.index.set(row[0], row);
    this.maxLength = [...this.index.keys()].reduce(
      (n, p) => Math.max(n, p.length),
      0,
    );
  }
  accept(raw: DecodedPhoneme[]): PositionEvent | undefined {
    const phones = raw.filter((p) => p.p !== "|");
    const boundaries = new Set<number>([0]);
    let offset = 0;
    for (const phone of raw) {
      if (phone.p === "|") boundaries.add(offset);
      else offset++;
    }
    // A substring inside a word is not a Quran phrase. In particular, "lam"
    // inside "walam" must not relocate Al-Ikhlas to a different surah.
    for (let end = Math.max(1, this.processed); end <= phones.length; end++) {
      if (!boundaries.has(end)) continue;
      let text = "";
      for (
        let start = end - 1;
        start >= Math.max(0, end - this.maxLength);
        start--
      ) {
        text = phones[start].p + text;
        if (!boundaries.has(start)) continue;
        const row = this.index.get(text);
        if (!row) continue;
        const segment = phones.slice(start, end);
        const confidence =
          segment.reduce((s, p) => s + p.conf, 0) / segment.length;
        if (
          confidence < 0.8 ||
          segment.some(
            (p) => !Number.isFinite(p.conf) || p.conf < 0.5 || p.conf > 1,
          )
        )
          continue;
        const [, surah, ayah, word, finish] = row;
        const ref = { surah, ayah, word: finish };
        this.latest = {
          end,
          event: {
            type: "position",
            v: 1,
            referenceVersion: "ref-v3",
            timeMs: phones[end - 1].end * 40,
            state: "locked",
            expected: null,
            observed: [
              {
                word: ref,
                span: { start: { surah, ayah, word }, end: ref },
                confidence,
                cost: 0,
                per: 0,
              },
            ],
          },
        };
        break;
      }
    }
    this.processed = phones.length;
    // Retain a recovered location briefly while the next word is still forming.
    if (this.latest && phones.length - this.latest.end <= 6)
      return this.latest.event;
  }
}
