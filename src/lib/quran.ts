export interface QuranRow {
  surah: number;
  ayah: number;
  text_uthmani: string;
  surah_name: string;
  surah_name_en: string;
  wordRanges: [number, number][];
}
export interface Surah {
  number: number;
  name: string;
  arabic: string;
  count: number;
}
export interface Passage {
  surah: number;
  fromAyah: number;
  toAyah: number;
}
export interface Quran {
  rows: QuranRow[];
  surahs: Surah[];
  ayah: (s: number, a: number) => QuranRow | undefined;
}

export function indexQuran(rows: QuranRow[]): Quran {
  const map = new Map(rows.map((r) => [`${r.surah}:${r.ayah}`, r]));
  const surahs: Surah[] = [];
  for (const r of rows) {
    const s = surahs[r.surah - 1];
    if (s) s.count = Math.max(s.count, r.ayah);
    else
      surahs[r.surah - 1] = {
        number: r.surah,
        name: r.surah_name_en,
        arabic: r.surah_name,
        count: r.ayah,
      };
  }
  return { rows, surahs, ayah: (s, a) => map.get(`${s}:${a}`) };
}
export function passageLabel(quran: Quran, p: Passage): string {
  return `${quran.surahs[p.surah - 1].name} · ${p.fromAyah}${p.toAyah !== p.fromAyah ? `–${p.toAyah}` : ""}`;
}
export function validPassage(quran: Quran, p: Passage): boolean {
  return (
    Number.isInteger(p.surah) &&
    Number.isInteger(p.fromAyah) &&
    Number.isInteger(p.toAyah) &&
    p.fromAyah >= 1 &&
    p.toAyah >= p.fromAyah &&
    p.toAyah <= (quran.surahs[p.surah - 1]?.count ?? 0)
  );
}
