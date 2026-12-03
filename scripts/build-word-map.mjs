import { readFileSync, writeFileSync } from "node:fs";

// Preserve the display source verbatim. Align engine words by base-letter offsets,
// accounting for unnumbered basmalas and joined words such as ba'dama.
const rows = JSON.parse(readFileSync("public/quran.json", "utf8"));
const reference = JSON.parse(
  readFileSync("node_modules/@tilawa/core/assets/ref-v3.json", "utf8"),
);
const letter = /[\u0621-\u063A\u0641-\u064A\u0671]/;
const canonical = (text) =>
  [...text.normalize("NFD")]
    .map((c) => (c === "\u0654" || c === "\u0655" ? "ء" : c))
    .filter((c) => letter.test(c))
    .join("");
for (let i = 0; i < rows.length; i++) {
  const row = rows[i];
  const ref = reference.ayahs[i];
  if (row.surah !== ref.s || row.ayah !== ref.a)
    throw new Error("Reference order mismatch");
  const text = row.text_uthmani;
  // The display source spells the first word of Yusuf 39/41 with an additional
  // alif-maqsura before the dagger alif. Ignore it for alignment, never display.
  const orthographicCarrier =
    ref.s === 12 && [39, 41].includes(ref.a) ? text.indexOf("ىٰ") : -1;
  const letters = Array.from({ length: text.length }, (_, i) => i)
    .filter((i) => i !== orthographicCarrier)
    .flatMap((i) => [...canonical(text[i])].map((c) => ({ i, c })));
  const indices = letters.map((l) => l.i);
  const display = letters.map((l) => l.c).join("");
  const expected = ref.w.map(canonical).join("");
  const prefix =
    row.ayah === 1 && row.surah !== 1 && row.surah !== 9
      ? canonical(rows[0].text_uthmani)
      : "";
  if (display !== prefix + expected)
    throw new Error(`Cannot safely map ${ref.s}:${ref.a}`);
  let offset = prefix.length;
  row.wordRanges = ref.w.map((word) => {
    const start = indices[offset];
    offset += canonical(word).length;
    let end = indices[offset - 1] + 1;
    while (
      end < text.length &&
      !/\s/.test(text[end]) &&
      !letter.test(text[end])
    )
      end++;
    return [start, end];
  });
}
writeFileSync("public/quran.json", JSON.stringify(rows));
const counts = Array(114).fill(0);
for (const row of rows)
  counts[row.surah - 1] = Math.max(counts[row.surah - 1], row.ayah);
writeFileSync("src/lib/surah-counts.json", JSON.stringify(counts));
console.log(`Mapped ${rows.length} ayahs without modifying display text.`);
