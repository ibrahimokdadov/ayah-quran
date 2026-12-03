import { indexQuran, type Quran, type Passage } from "../lib/quran";
import counts from "../lib/surah-counts.json";

export const TRANSLATION = {
  name: "M. M. Pickthall",
  title: "The Meaning of the Glorious Koran (1930)",
  source: "https://tanzil.net/trans/en.pickthall",
};
export interface ReadingData {
  quran: Quran;
  translations: Map<string, string>;
}
export const ayahKey = (surah: number, ayah: number) => `${surah}:${ayah}`;
export function validRange(p: Passage): boolean {
  return (
    !!p &&
    Number.isInteger(p.surah) &&
    Number.isInteger(p.fromAyah) &&
    Number.isInteger(p.toAyah) &&
    p.fromAyah > 0 &&
    p.toAyah >= p.fromAyah &&
    p.toAyah <= (counts[p.surah - 1] ?? 0)
  );
}
export function parseTranslation(text: string): Map<string, string> {
  const translations = new Map<string, string>();
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!line || line.startsWith("#")) continue;
    const match = line.match(/^(\d+)\|(\d+)\|(.+)$/);
    if (!match) throw new Error("The translation file is incomplete.");
    const s = Number(match[1]),
      a = Number(match[2]);
    const key = ayahKey(s, a);
    if (
      !validRange({ surah: s, fromAyah: a, toAyah: a }) ||
      translations.has(key)
    )
      throw new Error("Invalid translation reference.");
    translations.set(key, match[3]);
  }
  if (translations.size !== 6236)
    throw new Error("The translation file is incomplete.");
  return translations;
}
export async function loadReadingData(
  signal: AbortSignal,
): Promise<ReadingData> {
  const [q, t] = await Promise.all([
    fetch("/quran.json", { signal }),
    fetch("/translations/en.pickthall.txt", { signal }),
  ]);
  if (!q.ok || !t.ok) throw new Error("Reading resources could not load.");
  const [rows, text] = await Promise.all([q.json(), t.text()]);
  return { quran: indexQuran(rows), translations: parseTranslation(text) };
}
export function passageRows(data: ReadingData, passages: Passage[]) {
  const seen = new Set<string>();
  return passages.flatMap((p) => {
    if (!validRange(p)) return [];
    return Array.from(
      { length: p.toAyah - p.fromAyah + 1 },
      (_, i) => p.fromAyah + i,
    ).flatMap((a) => {
      const key = ayahKey(p.surah, a);
      if (seen.has(key)) return [];
      seen.add(key);
      const row = data.quran.ayah(p.surah, a);
      return row
        ? [{ ...row, translation: data.translations.get(key)!, key }]
        : [];
    });
  });
}
