import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

// Local SDK correction, pinned to the source version tested by the audio replay.
// With only two preceding ayahs, drifting from 112:3 to 112:4 removes 112:1
// from local search precisely when a reciter repeats it. See prototype notes.
const require = createRequire(import.meta.url);
const root = dirname(require.resolve("@tilawa/core/package.json"));
const { version } = JSON.parse(
  readFileSync(join(root, "package.json"), "utf8"),
);
if (version !== "2.0.1")
  throw new Error(
    "Review the Tilawa backtracking patch before updating the SDK.",
  );
const path = join(root, "dist/engine/local.js");
const source = readFileSync(path, "utf8");
const before = "const BACK_AYAHS = 2;";
const after =
  "const BACK_AYAHS = 8; // Tilawa companion: retain earlier ayahs during repeats.";
if (!source.includes(after)) {
  if (source.split(before).length !== 2)
    throw new Error("Tilawa local-search source changed; patch not applied.");
  writeFileSync(path, source.replace(before, after));
}
