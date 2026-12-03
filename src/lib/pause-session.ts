import type {
  Tilawa,
  TilawaSession,
  EngineEvent,
  PhonemeEvidence,
  AudioTap,
  SessionState,
} from "@tilawa/core";

/** Reset acoustic context after 300 ms of quiet, without dropping any samples.
 * Fresh contexts prevent a preceding ayah's ending from consuming the next
 * opening. The outer clock, evidence and app review history remain continuous.
 * Inference stays serialized; only one decoder is active at a time.
 */
export function createPauseAwareSession(
  engine: Tilawa,
): TilawaSession & { readonly contextCount: number } {
  const policy = { confirm: { after: "next-word" as const } };
  let current = engine.startFreeRecitation(policy);
  const first = current;
  let state: SessionState = "active",
    totalMs = 0,
    offsetMs = 0,
    segment = 0;
  let quietMs = 0,
    voiced = false,
    startedAt: string | null = null;
  let queue: Promise<unknown> = Promise.resolve(),
    ending: Promise<EngineEvent[]> | undefined;
  const subscribers = new Set<(e: EngineEvent) => void>(),
    taps = new Set<AudioTap>(),
    ended = new Set<() => void>();
  const committed: PhonemeEvidence[] = [];
  const events: EngineEvent[] = [];
  let converted = 0;
  const evidence = () => {
    const cells = current.evidence();
    for (; converted < cells.length; converted++) {
      const cell = cells[converted],
        shift = offsetMs / cell.frameMs;
      // Checker posteriors belong to the active decoder. The outer verifier
      // needs only phonemes, so completed contexts release their large buffers.
      committed.push({
        inventory: cell.inventory,
        frameMs: cell.frameMs,
        decodedTo:
          cell.decodedTo === undefined ? undefined : cell.decodedTo + shift,
        phonemes: cell.phonemes.map((p) => ({
          ...p,
          start: p.start + shift,
          end: p.end + shift,
        })),
      });
    }
    return committed;
  };
  const bind = () =>
    current.subscribe((e) => {
      if (e.type === "capabilities") return;
      evidence();
      const shifted: EngineEvent =
        e.type === "checker"
          ? {
              ...e,
              id: `segment-${segment}:${e.id}`,
              timeMs: e.timeMs + offsetMs,
            }
          : { ...e, timeMs: e.timeMs + offsetMs };
      events.push(shifted);
      subscribers.forEach((fn) => fn(shifted));
    });
  const closeBoundary = () => {
    const last = committed.at(-1);
    if (!last) return;
    const frame = totalMs / last.frameMs;
    // A closed audio context is a known word boundary even when CTC omits its
    // final separator. This delimiter cannot supply any word/phoneme credit.
    committed.push({
      inventory: last.inventory,
      frameMs: last.frameMs,
      phonemes: [
        Object.assign(
          { p: "|", conf: 1, start: frame, end: frame },
          { contextBoundary: true },
        ),
      ],
    });
  };
  bind();
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work);
    queue = run.catch(() => {});
    return run;
  };
  const notifyEnd = () => {
    ended.forEach((fn) => fn());
    ended.clear();
  };
  const result: TilawaSession & { readonly contextCount: number } = {
    get contextCount() {
      return segment + 1;
    },
    id: first.id,
    mode: "free",
    passage: null,
    policy: first.policy,
    capabilities: first.capabilities,
    get state() {
      return state;
    },
    get startedAt() {
      return startedAt;
    },
    vad: false,
    now: () => totalMs,
    subscribe(fn) {
      subscribers.add(fn);
      fn(first.capabilities);
      return () => subscribers.delete(fn);
    },
    onAudio(fn) {
      taps.add(fn);
      return () => taps.delete(fn);
    },
    onEnded(fn) {
      if (state === "ended" || state === "disposed") fn();
      else ended.add(fn);
      return () => ended.delete(fn);
    },
    evidence,
    idle: async () => {
      await queue;
    },
    mistakes: () =>
      events.filter(
        (e): e is Extract<EngineEvent, { type: "checker" }> =>
          e.type === "checker" && e.state === "confirmed",
      ),
    pushEvidence() {
      throw new Error("Use PCM audio with the pause-aware listener");
    },
    endEvidence() {
      throw new Error("Use end() with the pause-aware listener");
    },
    pushAudio(samples, rate) {
      if (state !== "active")
        return Promise.reject(new Error("The listener has ended"));
      const pcm = samples.slice();
      return serial(async () => {
        if (state === "disposed") return [];
        startedAt ??= new Date().toISOString();
        const before = events.length;
        // Use 20 ms windows even when a file/driver pushes larger chunks.
        const step = Math.max(1, Math.round(rate * 0.02));
        for (let at = 0; at < pcm.length; at += step) {
          if (result.state === "disposed") break;
          const part = pcm.subarray(at, at + step),
            duration = (part.length / rate) * 1000;
          let power = 0;
          for (const sample of part) power += sample * sample;
          const audible = 10 * Math.log10(power / part.length + 1e-12) > -50;
          if (audible) {
            voiced = true;
            quietMs = 0;
          } else quietMs += duration;
          if (rate === 16000) taps.forEach((fn) => fn(part, totalMs));
          totalMs += duration;
          await current.pushAudio(part, rate);
          if (voiced && quietMs >= 300) {
            await current.end();
            evidence();
            closeBoundary();
            current.dispose();
            offsetMs = totalMs;
            segment++;
            converted = 0;
            voiced = false;
            quietMs = 0;
            current = engine.startFreeRecitation(policy);
            bind();
          }
        }
        evidence();
        return events.slice(before);
      });
    },
    end() {
      if (state === "disposed") return Promise.resolve([]);
      if (ending) return ending;
      state = "ending";
      ending = serial(async () => {
        const before = events.length;
        await current.end();
        evidence();
        closeBoundary();
        if (state !== "disposed") state = "ended";
        notifyEnd();
        return events.slice(before);
      });
      return ending;
    },
    dispose() {
      state = "disposed";
      subscribers.clear();
      taps.clear();
      current.dispose();
      committed.length = 0;
      events.length = 0;
      notifyEnd();
    },
  };
  return result;
}
