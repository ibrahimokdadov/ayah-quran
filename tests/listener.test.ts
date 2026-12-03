import { beforeEach, describe, expect, it, vi } from "vitest";
const sdk = vi.hoisted(() => ({
  createTilawa: vi.fn(),
  prepareMicrophone: vi.fn(),
}));
vi.mock("@tilawa/core/web", () => sdk);
import { Listener } from "../src/lib/listener";

const passage = { surah: 1, fromAyah: 1, toAyah: 7 };
const handlers = [vi.fn(), vi.fn(), vi.fn(), vi.fn()] as const;
function fixture() {
  const mic = { stop: vi.fn().mockResolvedValue([]) };
  const session = {
    subscribe: vi.fn(),
    end: vi.fn().mockResolvedValue([]),
    dispose: vi.fn(),
    state: "active",
  };
  const engine = {
    startMemorization: vi.fn().mockReturnValue(session),
    startFreeRecitation: vi.fn().mockReturnValue(session),
    listen: vi.fn().mockResolvedValue(mic),
    dispose: vi.fn().mockResolvedValue(undefined),
  };
  const prepared = {
    release: vi.fn(),
    stream: Promise.resolve({}),
    context: {},
  };
  sdk.prepareMicrophone.mockReturnValue(prepared);
  sdk.createTilawa.mockResolvedValue(engine);
  return { engine, mic, prepared, session };
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("navigator", { userAgent: "Desktop", maxTouchPoints: 0 });
});

describe("microphone and model lifetime", () => {
  it("checks new phonemes without a position event and stops polling on disposal", async () => {
    vi.useFakeTimers();
    try {
      const f = fixture();
      const evidence = vi.fn().mockReturnValue([]);
      Object.assign(f.session, {
        id: "test",
        policy: {},
        capabilities: { type: "capabilities" },
        evidence,
      });
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => ({
          ok: true,
          json: async () =>
            url.includes("phrases.json")
              ? []
              : {
                  words: [{ surah: 112, ayah: 1, word: 1, forms: ["قuل"] }],
                  prefixes: [],
                },
        })),
      );
      const audit = vi.fn();
      const listener = new Listener({ verifyRecall: true });
      await listener.start(
        { surah: 112, fromAyah: 1, toAyah: 1 },
        ...handlers,
        audit,
      );
      evidence.mockReturnValue([
        {
          inventory: "tilawa-atomic-v3",
          frameMs: 40,
          phonemes: Array.from("قuل", (p, i) => ({
            p,
            conf: 0.95,
            start: i,
            end: i + 1,
          })),
        },
      ]);
      await vi.advanceTimersByTimeAsync(151);
      expect(audit).toHaveBeenCalledWith(
        expect.objectContaining({
          words: [expect.objectContaining({ word: 1, status: "supported" })],
        }),
        false,
      );
      await listener.dispose();
      audit.mockClear();
      await vi.advanceTimersByTimeAsync(1000);
      expect(audit).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
  it("uses free recitation for listening identification without a declared passage", async () => {
    const f = fixture();
    const listener = new Listener();
    await listener.start(null, ...handlers);
    expect(f.engine.startFreeRecitation).toHaveBeenCalledOnce();
    expect(f.engine.startMemorization).not.toHaveBeenCalled();
    await listener.dispose();
  });
  it("prepares capture during the click and stops it before disposing the model", async () => {
    const f = fixture();
    const listener = new Listener();
    const started = listener.start(passage, ...handlers);
    expect(sdk.prepareMicrophone).toHaveBeenCalledOnce();
    await started;
    expect(f.engine.startMemorization).toHaveBeenCalledWith(passage, {
      confirm: { after: "next-word" },
    });
    await listener.dispose();
    expect(f.mic.stop).toHaveBeenCalled();
    expect(f.session.dispose).toHaveBeenCalled();
    expect(f.engine.dispose).toHaveBeenCalled();
    expect(f.mic.stop.mock.invocationCallOrder[0]).toBeLessThan(
      f.engine.dispose.mock.invocationCallOrder[0],
    );
  });
  it("releases a pending microphone on cancellation and disposes a model that arrives late", async () => {
    const f = fixture();
    let resolve!: (value: typeof f.engine) => void;
    sdk.createTilawa.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const listener = new Listener();
    const started = listener.start(passage, ...handlers);
    const rejection = expect(started).rejects.toMatchObject({
      name: "AbortError",
    });
    await listener.dispose();
    expect(f.prepared.release).toHaveBeenCalled();
    resolve(f.engine);
    await rejection;
    expect(f.engine.dispose).toHaveBeenCalled();
    expect(f.engine.listen).not.toHaveBeenCalled();
  });
  it("handles denied permission without starting an audio session", async () => {
    const f = fixture();
    f.prepared.stream = Promise.reject(
      new DOMException("Denied", "NotAllowedError"),
    );
    const listener = new Listener();
    await expect(listener.start(passage, ...handlers)).rejects.toMatchObject({
      name: "NotAllowedError",
    });
    expect(f.prepared.release).toHaveBeenCalled();
    expect(f.engine.listen).not.toHaveBeenCalled();
  });
  it("selects the smaller WASM model for an iPad even if it reports a desktop user agent", async () => {
    fixture();
    vi.stubGlobal("navigator", { userAgent: "Macintosh", maxTouchPoints: 5 });
    const listener = new Listener();
    await listener.start(passage, ...handlers);
    expect(sdk.createTilawa).toHaveBeenCalledWith(
      expect.objectContaining({ tier: "lite", providers: ["wasm"] }),
    );
    await listener.dispose();
  });
});
