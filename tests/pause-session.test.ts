import { describe, it, expect, vi } from "vitest";
import type { Tilawa, TilawaSession, EngineEvent } from "@tilawa/core";
import { createPauseAwareSession } from "../src/lib/pause-session";
function fixture() {
  const sessions: { pcm: number[]; disposed: boolean }[] = [];
  const engine = {
    startFreeRecitation: vi.fn(() => {
      const item = { pcm: [] as number[], disposed: false };
      sessions.push(item);
      const callbacks = new Set<(e: EngineEvent) => void>();
      let now = 0;
      return {
        id: "test",
        policy: {},
        capabilities: { type: "capabilities" },
        subscribe(fn: (e: EngineEvent) => void) {
          callbacks.add(fn);
          return () => callbacks.delete(fn);
        },
        evidence: () => [],
        async pushAudio(pcm: Float32Array, rate: number) {
          item.pcm.push(...pcm);
          now += (pcm.length / rate) * 1000;
          return [];
        },
        end: async () => [],
        dispose() {
          item.disposed = true;
        },
        now: () => now,
      } as unknown as TilawaSession;
    }),
  } as unknown as Tilawa;
  return { engine, sessions };
}
describe("pause-aware acoustic contexts", () => {
  it("preserves every PCM sample and the outer clock across a quiet reset", async () => {
    const f = fixture(),
      s = createPauseAwareSession(f.engine);
    const pcm = new Float32Array(32000);
    pcm.fill(0.15, 0, 6400);
    pcm.fill(0.15, 25600);
    await s.pushAudio(pcm, 16000);
    await s.end();
    expect(f.sessions).toHaveLength(2);
    expect(f.sessions.flatMap((x) => x.pcm)).toEqual([...pcm]);
    expect(s.now()).toBe(2000);
    expect(s.state).toBe("ended");
    s.dispose();
    expect(f.sessions.every((x) => x.disposed)).toBe(true);
  });
  it("does not chop a sustained word or repeatedly reset on silence", async () => {
    const f = fixture(),
      s = createPauseAwareSession(f.engine);
    await s.pushAudio(new Float32Array(32000), 16000);
    await s.pushAudio(new Float32Array(32000).fill(0.1), 16000);
    expect(f.sessions).toHaveLength(1);
    await s.end();
    s.dispose();
  });
  it("rejects new audio after stopping", async () => {
    const f = fixture(),
      s = createPauseAwareSession(f.engine);
    await s.end();
    await expect(s.pushAudio(new Float32Array(320), 16000)).rejects.toThrow(
      "ended",
    );
    s.dispose();
  });
});
