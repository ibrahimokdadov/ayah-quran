import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { loadReferenceIndex } from "@tilawa/core";
const asset = JSON.parse(
  readFileSync("node_modules/@tilawa/core/assets/ref-v3.json", "utf8"),
);
const index = loadReferenceIndex(asset);
const basmalahWords = index.words.flatMap((word, i) =>
  word.surah === 1 && word.ayah === 1
    ? [{ surah: 1, ayah: 1, word: word.word, forms: index.wordForms[i] }]
    : [],
);
let basmalahPrefixes = [""];
for (const word of basmalahWords)
  basmalahPrefixes = basmalahPrefixes.flatMap((prefix) =>
    word.forms.filter(Boolean).map((f) => prefix + f),
  );
basmalahPrefixes = [...new Set(basmalahPrefixes)];
mkdirSync("public/verification", { recursive: true });
for (let surah = 1; surah <= 114; surah++) {
  const words = index.words.flatMap((word, i) =>
    word.surah === surah
      ? [{ surah, ayah: word.ayah, word: word.word, forms: index.wordForms[i] }]
      : [],
  );
  writeFileSync(
    `public/verification/${surah}.json`,
    JSON.stringify({
      referenceVersion: asset.version,
      words,
      prefixes: surah === 1 || surah === 9 ? [] : basmalahPrefixes,
      basmalahWords,
      basmalahPrefixes,
    }),
  );
}
// Unique three-word phrases allow passage recovery without the SDK's local
// position bias. Ambiguous phrases never choose a location.
const phrases = new Map();
for (let i = 0; i < index.words.length - 2; i++) {
  const first = index.words[i],
    last = index.words[i + 2];
  if (first.surah !== last.surah || first.ayah !== last.ayah) continue;
  let forms = [""];
  for (let j = i; j <= i + 2; j++)
    forms = forms.flatMap((prefix) =>
      index.wordForms[j].filter(Boolean).map((f) => prefix + f),
    );
  const location = [first.surah, first.ayah, first.word, last.word];
  for (const form of new Set(forms)) {
    if (form.length < 10) continue;
    const existing = phrases.get(form);
    if (existing === undefined) phrases.set(form, location);
    else if (JSON.stringify(existing) !== JSON.stringify(location))
      phrases.set(form, null);
  }
}
writeFileSync(
  "public/verification/phrases.json",
  JSON.stringify(
    [...phrases].filter(([, r]) => r !== null).map(([p, r]) => [p, ...r]),
  ),
);
