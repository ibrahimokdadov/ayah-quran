import { createPauseAwareSession } from "../../src/lib/pause-session";
import { createTilawa } from "@tilawa/core/web";
import type { EngineEvent } from "@tilawa/core";
import { auditSelection } from "../../src/memorize/selection-audit";
import { RecallTracker, summarize } from "../../src/memorize/recall";
import { indexQuran } from "../../src/lib/quran";
import { PassageMatcher } from "../../src/memorize/passage-matcher";

export async function runAccuracyCases(tier: "lite" | "full" = "lite") {
  const ctx = new AudioContext({ sampleRate: 16000 });
  const clips = await Promise.all(
    [1, 2, 3, 4, 5, 6].map(async (n) =>
      ctx.decodeAudioData(
        await (await fetch(`/accuracy-word-${n}.mp3`)).arrayBuffer(),
      ),
    ),
  );
  const quran = indexQuran(await (await fetch("/quran.json")).json());
  const engine = await createTilawa({
    tier,
    providers: ["wasm"],
    recordEvidence: true,
  });
  const reference = await (await fetch("/verification/112.json")).json();
  const phrases = await (await fetch("/verification/phrases.json")).json();
  const cases = [
    { name: "clean", words: [1, 2, 3, 4] },
    { name: "omit-first", words: [2, 3, 4] },
    { name: "omit-middle", words: [1, 2, 4] },
    { name: "replace-middle", words: [1, 4, 3, 4] },
    { name: "extra-word", words: [1, 2, 3, 4, 4] },
    { name: "repeat", words: [1, 2, 3, 4, 1, 2, 3, 4] },
    { name: "natural-clean", words: [5] },
    { name: "natural-repeat", words: [5, 5] },
    { name: "wrong-surah", words: [5, 6] },
    { name: "omit-first-then-retry", words: [2, 3, 4, 5] },
  ];
  const results = [];
  try {
    for (const example of cases) {
      const session = createPauseAwareSession(engine);
      const events: EngineEvent[] = [];
      const tracker = new RecallTracker(quran, {
        surah: 112,
        fromAyah: 1,
        toAyah: 1,
      });
      const matcher = new PassageMatcher(phrases, reference.words);
      const liveFeedback: unknown[] = [];
      const preview = () => {
        tracker.previewAudit({
          ...auditSelection(
            reference.words.filter((w: { ayah: number }) => w.ayah === 1),
            session.evidence().flatMap((c) => c.phonemes),
            events.filter((e) => e.type === "position"),
            reference.prefixes,
            reference.words,
            true,
          ),
          throughMs: session.now(),
        });
        if (tracker.snapshot.liveFeedback)
          liveFeedback.push({ ...tracker.snapshot.liveFeedback });
      };
      session.subscribe((e) => {
        if (e.type === "position")
          e =
            matcher.accept(
              session.evidence().flatMap((cell) => cell.phonemes),
            ) ?? e;
        events.push(e);
        preview();
        tracker.accept(e, 0);
        preview();
      });
      const inspect = () => {
        const recovered = matcher.accept(
          session.evidence().flatMap((c) => c.phonemes),
        );
        if (
          recovered &&
          !events.some(
            (e) =>
              e.type === "position" &&
              e.timeMs === recovered.timeMs &&
              JSON.stringify(e.observed[0]?.word) ===
                JSON.stringify(recovered.observed[0]?.word),
          )
        ) {
          events.push(recovered);
          preview();
          tracker.accept(recovered, session.now());
        }
        preview();
      };
      const gap = 1600;
      const gaps = example.words.map((_, i) =>
        example.name === "omit-first-then-retry" && i === 2 ? 6400 : gap,
      );
      const pcm = new Float32Array(
        example.words.reduce(
          (n, w, i) => n + clips[w - 1].length + gaps[i],
          16000,
        ),
      );
      let at = 0;
      for (const [i, w] of example.words.entries()) {
        pcm.set(clips[w - 1].getChannelData(0), at);
        at += clips[w - 1].length + gaps[i];
      }
      for (let i = 0; i < pcm.length; i += 1600) {
        await session.pushAudio(pcm.slice(i, i + 1600), 16000);
        inspect();
      }
      const feedbackBeforeFinish = [...liveFeedback];
      await session.end();
      inspect();
      const phonemes = session
        .evidence()
        .flatMap((e) => e.phonemes)
        .map((p) => ({ ...p }));
      const audit = auditSelection(
        reference.words.filter((w: { ayah: number }) => w.ayah === 1),
        phonemes,
        events.filter((e) => e.type === "position"),
        reference.prefixes,
        reference.words,
      );
      tracker.applyAudit(audit);
      results.push({
        name: example.name,
        feedbackBeforeFinish,
        events,
        phonemes,
        audit,
        summary: summarize(tracker.snapshot),
        issues: tracker.snapshot.issues,
      });
      session.dispose();
    }
  } finally {
    await engine.dispose();
    await ctx.close();
  }
  return results;
}
