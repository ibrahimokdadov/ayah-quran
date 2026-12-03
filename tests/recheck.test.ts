import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { indexQuran } from "../src/lib/quran";
import {
  RecallTracker,
  summarize,
  type RecallSnapshot,
} from "../src/memorize/recall";
import {
  addRecheck,
  recheckPlan,
  recheckVerified,
  hasVerifiedEnding,
} from "../src/memorize/recheck";
import { makeCheck, readChecks } from "../src/memorize/history";

const quran = indexQuran(JSON.parse(readFileSync("public/quran.json", "utf8")));
function original() {
  const tracker = new RecallTracker(quran, {
    surah: 112,
    fromAyah: 1,
    toAyah: 4,
  });
  tracker.applyAudit({
    words: tracker.snapshot.words.map((w) => ({
      ...w,
      status: w.ayah === 2 ? ("uncertain" as const) : ("supported" as const),
      observed: "fixture",
      confidence: 1,
    })),
  });
  return tracker.copy();
}
function retry(ayah = 2) {
  const tracker = new RecallTracker(quran, {
    surah: 112,
    fromAyah: ayah,
    toAyah: ayah,
  });
  tracker.applyAudit({
    words: tracker.snapshot.words.map((w) => ({
      ...w,
      status: "supported",
      observed: "fixture",
      confidence: 1,
    })),
  });
  return tracker.copy();
}
describe("whole-ayah rechecks", () => {
  it("groups unverified words into one prompt, without calling them mistakes", () => {
    expect(
      recheckPlan(original()).map(({ ayah, reason }) => ({ ayah, reason })),
    ).toEqual([{ ayah: 2, reason: "Not clearly heard" }]);
  });
  it("includes every skipped ayah, hints and unassessed words", () => {
    const s = original();
    s.words[0].hinted = true;
    s.words
      .filter((w) => w.ayah === 4)
      .forEach((w) => (w.verification = "unassessed"));
    s.issues[0].source = "sequence";
    s.issues[0].skippedAyahs = [2, 3];
    expect(recheckPlan(s).map((r) => r.reason)).toEqual([
      "Try without a hint",
      "Skipped ayah",
      "Skipped ayah",
      "Not checked yet",
    ]);
  });
  it("requires the entire expected ayah, a final audit, no hints and no unresolved warnings", () => {
    const s = original();
    expect(recheckVerified(s, retry())).toBe(true);
    const bad: RecallSnapshot[] = [
      retry(),
      retry(),
      retry(),
      retry(),
      retry(),
      retry(),
    ];
    bad[0].words.pop();
    bad[1].words[0].verification = "uncertain";
    bad[2].words[0].hinted = true;
    bad[3].interrupted = true;
    bad[4].auditComplete = false;
    bad[5].issues = s.issues;
    bad.forEach((r) => expect(recheckVerified(s, r)).toBe(false));
  });
  it("does not fabricate a first-attempt score after a successful retry", () => {
    const s = original(),
      before = structuredClone(s);
    const updated = addRecheck(s, retry());
    expect(recheckPlan(updated)[0].verified).toBe(true);
    expect(s).toEqual(before);
    expect(summarize(updated)).toEqual(summarize(s));
    expect(summarize(updated).percent).toBeNull();
    const failed = retry();
    failed.words[0].verification = "uncertain";
    expect(recheckPlan(addRecheck(updated, failed))[0].verified).toBe(false);
  });
  it("saves retry progress and reopens it without replacing the first attempt", () => {
    const s = addRecheck(original(), retry());
    const saved = makeCheck(s, "test");
    vi.stubGlobal("localStorage", { getItem: () => JSON.stringify([saved]) });
    try {
      const loaded = readChecks();
      expect(loaded.error).toBe("");
      expect(recheckPlan(loaded.checks[0].snapshot)[0].verified).toBe(true);
      expect(loaded.checks[0].practiceAyahs).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("only ends on closed final-word evidence; repeated earlier ayahs invalidate it", () => {
    const s = retry();
    s.cursor = s.words.length - 1;
    const words = s.words.map((w, n) => ({
      ...w,
      status: "supported" as const,
      observed: "fixture",
      confidence: 1,
      endMs: (n + 1) * 100,
    }));
    expect(hasVerifiedEnding(s, { words, settledThroughMs: 1000 })).toBe(true);
    expect(hasVerifiedEnding(s, { words })).toBe(false);
    expect(hasVerifiedEnding(s, { words, settledThroughMs: 50 })).toBe(false);
    words[0].endMs = 2000;
    expect(hasVerifiedEnding(s, { words, settledThroughMs: 3000 })).toBe(false);
  });
});
