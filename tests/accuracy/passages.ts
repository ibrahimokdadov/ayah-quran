import { createPauseAwareSession } from "../../src/lib/pause-session";
import { createTilawa } from "@tilawa/core/web";
import { indexQuran } from "../../src/lib/quran";
import { RecallTracker, summarize } from "../../src/memorize/recall";
import { auditSelection } from "../../src/memorize/selection-audit";
import { PassageMatcher } from "../../src/memorize/passage-matcher";
import type { PositionEvent } from "@tilawa/core";
export async function runPassageCases() {
  const ctx = new AudioContext({ sampleRate: 16000 });
  const quran = indexQuran(await (await fetch("/quran.json")).json());
  const phrases = await (await fetch("/verification/phrases.json")).json();
  const engine = await createTilawa({
    tier: "full",
    providers: ["wasm"],
    recordEvidence: true,
  });
  const results = [];
  try {
    for (const [surah, fromAyah, toAyah] of [
      [107, 1, 7],
      [112, 1, 4],
      [107, 5, 5],
      [107, 6, 6],
      [112, 2, 2],
      [107, 1, 1],
    ]) {
      const ref = await (await fetch(`/verification/${surah}.json`)).json();
      const surahWords = ref.words;
      ref.words = ref.words.filter(
        (w: { ayah: number }) => w.ayah >= fromAyah && w.ayah <= toAyah,
      );
      const passage = { surah, fromAyah, toAyah };
      const tracker = new RecallTracker(quran, passage),
        matcher = new PassageMatcher(phrases, surahWords);
      const session = createPauseAwareSession(engine);
      const positions: PositionEvent[] = [];
      const reveals: any[] = [];
      session.subscribe((e) => {
        if (e.type === "position") {
          e =
            matcher.accept(session.evidence().flatMap((c) => c.phonemes)) ?? e;
          positions.push(e);
        }
        if (e.type === "position")
          tracker.previewAudit({
            ...auditSelection(
              ref.words,
              session.evidence().flatMap((c) => c.phonemes),
              positions,
              ref.prefixes,
              surahWords,
              true,
            ),
            throughMs: session.now(),
          });
        tracker.accept(e, session.now());
        if (e.type === "position") {
          const raw = session.evidence().flatMap((c) => c.phonemes);
          tracker.previewAudit(
            auditSelection(
              ref.words,
              raw,
              positions,
              ref.prefixes,
              surahWords,
              true,
            ),
          );
          reveals.push({
            time: session.now(),
            cursor: tracker.snapshot.cursor,
            revealed: tracker.snapshot.words
              .filter((w) => w.revealed)
              .map((w) => `${w.ayah}:${w.word}`),
          });
        }
      });
      for (let a = fromAyah; a <= toAyah; a++) {
        const key = String(surah).padStart(3, "0") + String(a).padStart(3, "0");
        const clip = await ctx.decodeAudioData(
          await (await fetch(`/passage-${key}.mp3`)).arrayBuffer(),
        );
        const pcm = new Float32Array(clip.length + 4800);
        pcm.set(clip.getChannelData(0));
        for (let i = 0; i < pcm.length; i += 1600) {
          await session.pushAudio(pcm.slice(i, i + 1600), 16000);
          tracker.previewAudit({
            ...auditSelection(
              ref.words,
              session.evidence().flatMap((c) => c.phonemes),
              positions,
              ref.prefixes,
              surahWords,
              true,
            ),
            throughMs: session.now(),
          });
        }
      }
      const liveBeforeFinish = tracker.snapshot.words.map((w) => ({
        ayah: w.ayah,
        word: w.word,
        revealed: w.revealed,
      }));
      await session.end();
      const raw = session.evidence().flatMap((c) => c.phonemes);
      const audit = auditSelection(
        ref.words,
        raw,
        positions,
        ref.prefixes,
        surahWords,
      );
      tracker.applyAudit(audit);
      results.push({
        liveBeforeFinish,
        contexts: session.contextCount,
        surah,
        fromAyah,
        toAyah,
        audit,
        summary: summarize(tracker.snapshot),
        issues: tracker.snapshot.issues,
        raw,
        positions,
        reveals,
      });
      session.dispose();
    }
  } finally {
    await engine.dispose();
    await ctx.close();
  }
  return results;
}
