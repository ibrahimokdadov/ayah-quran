import { createTilawa, prepareMicrophone } from "@tilawa/core/web";
import type {
  Tilawa,
  TilawaSession,
  Microphone,
  LoadProgress,
  EngineEvent,
  PositionEvent,
} from "@tilawa/core";
import type { Passage } from "./quran";
import { createPauseAwareSession } from "./pause-session";
import { PassageMatcher, type PhraseRow } from "../memorize/passage-matcher";
import { inspectBasmalah } from "../memorize/basmalah";
import { type AuditWord, type RecallAudit } from "../memorize/audit";
import { auditSelection } from "../memorize/selection-audit";

/** Owns capture, download cancellation, and model lifetime for a single mounted recitation. */
export class Listener {
  constructor(
    private options: { tier?: "lite" | "full"; verifyRecall?: boolean } = {},
  ) {}
  private auditWords: AuditWord[] = [];
  private surahWords: AuditWord[] = [];
  private auditPrefixes: string[] = [];
  private basmalahWords: AuditWord[] = [];
  private onAudit?: (audit: RecallAudit, final?: boolean) => void;
  private audited = false;
  private positions: PositionEvent[] = [];
  private passageMatcher?: PassageMatcher;
  private captureStartedAt?: number;
  private evidenceTimer?: ReturnType<typeof setInterval>;
  private lastEvidenceKey = "";
  private lastGlobalKey = "";
  private emitEvent?: (event: EngineEvent) => void;

  private inspectSpeech(position?: PositionEvent) {
    if (this.closed || !this.session || !this.options.verifyRecall) return;
    const raw = this.session.evidence().flatMap((cell) => cell.phonemes);
    const now = this.session.now();
    const global = this.passageMatcher?.accept(raw);
    const globalKey = global
      ? `${global.timeMs}:${JSON.stringify(global.observed[0].word)}`
      : "";
    let candidate =
      global && globalKey !== this.lastGlobalKey ? global : position;
    const basmalah = inspectBasmalah(raw, this.basmalahWords);
    if (
      candidate?.observed[0]?.word.surah === 1 &&
      candidate.observed[0].word.ayah === 1 &&
      basmalah &&
      (basmalah.pending || candidate.timeMs <= basmalah.endMs + 400)
    )
      candidate = undefined;
    const freshCandidate = !!candidate;
    if (global) this.lastGlobalKey = globalKey;
    if (freshCandidate && candidate) this.positions.push(candidate);
    // Empty decoder cells do not rerun a full alignment. Run once more after a
    // pause so a completed last-word mismatch can surface without another word.
    const evidenceKey = `${raw.length}:${raw.at(-1)?.end}:${now - (raw.at(-1)?.end ?? 0) * 40 >= 800}`;
    if (evidenceKey === this.lastEvidenceKey && !freshCandidate) return;
    this.lastEvidenceKey = evidenceKey;
    const audit = auditSelection(
      this.auditWords,
      raw,
      this.positions,
      this.auditPrefixes,
      this.surahWords,
      true,
    );
    audit.throughMs = now;
    audit.basmalah = basmalah;
    if (basmalah?.pending && !basmalah.prefixComplete) {
      audit.words = this.auditWords.map((w) => ({
        ...w,
        status: "unassessed",
        observed: "",
        confidence: 0,
      }));
    }
    // Establish speech-backed progress before checking a proposed forward jump.
    // Reapply after a backward position resets the visible pass.
    this.onAudit?.(audit, false);
    if (freshCandidate && candidate) {
      this.emitEvent?.(candidate);
      this.onAudit?.(audit, false);
    }
  }
  /** Approximate audio-clock-to-event lag, not ground-truth word recognition latency. */
  eventLag(timeMs: number): number | undefined {
    return this.captureStartedAt === undefined
      ? undefined
      : Math.max(0, performance.now() - this.captureStartedAt - timeMs);
  }
  private engine?: Tilawa;
  private session?: TilawaSession;
  private mic?: Microphone;
  private controller = new AbortController();
  private release?: () => void;
  private closed = false;

  async start(
    passage: Passage | null,
    onProgress: (p: LoadProgress) => void,
    onEvent: (e: EngineEvent) => void,
    onLevel: (db: number) => void,
    onError: (error: unknown) => void,
    onAudit?: (audit: RecallAudit, final?: boolean) => void,
  ): Promise<void> {
    // Must run before the first await to retain the Safari user gesture.
    const prepared = prepareMicrophone();
    this.release = () => prepared.release();
    // Observe permission rejection immediately, even during a model download.
    const stream = prepared.stream.catch((error) => {
      this.controller.abort();
      throw error;
    });
    try {
      this.onAudit = onAudit;
      this.emitEvent = onEvent;
      const reference =
        this.options.verifyRecall && passage
          ? fetch(`/verification/${passage.surah}.json`, {
              signal: this.controller.signal,
            }).then(async (r) => {
              if (!r.ok)
                throw new Error("Verification reference could not load");
              const data = (await r.json()) as {
                words: AuditWord[];
                prefixes: string[];
                basmalahWords?: AuditWord[];
                basmalahPrefixes?: string[];
              };
              this.surahWords = data.words;
              this.auditWords = data.words.filter(
                (w) => w.ayah >= passage.fromAyah && w.ayah <= passage.toAyah,
              );
              const separateBasmalah =
                passage.surah !== 9 &&
                !(passage.surah === 1 && passage.fromAyah === 1);
              this.basmalahWords = separateBasmalah
                ? (data.basmalahWords ?? [])
                : [];
              this.auditPrefixes = separateBasmalah
                ? (data.basmalahPrefixes ?? data.prefixes)
                : [];
            })
          : Promise.resolve();
      const appleMobile =
        /iPhone|iPad|iPod/.test(navigator.userAgent) ||
        (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
      const [engine] = await Promise.all([
        createTilawa({
          tier: this.options.tier ?? (appleMobile ? "lite" : "auto"),
          providers: appleMobile ? ["wasm"] : undefined,
          signal: this.controller.signal,
          onProgress,
          recordEvidence: this.options.verifyRecall ?? false,
        }).then((engine) => {
          this.engine = engine;
          if (this.closed) {
            void engine.dispose();
            throw new DOMException("Cancelled", "AbortError");
          }
          return engine;
        }),
        stream,
        reference,
        this.options.verifyRecall
          ? fetch("/verification/phrases.json", {
              signal: this.controller.signal,
            }).then(async (r) => {
              if (!r.ok) throw new Error("Passage reference could not load");
              const rows = (await r.json()) as PhraseRow[];
              await reference;
              this.passageMatcher = new PassageMatcher(rows, this.surahWords);
            })
          : Promise.resolve(),
      ]);
      if (this.closed) throw new DOMException("Cancelled", "AbortError");
      this.session = this.options.verifyRecall
        ? createPauseAwareSession(engine)
        : passage
          ? engine.startMemorization(passage, {
              confirm: { after: "next-word" },
            })
          : engine.startFreeRecitation();
      this.session.subscribe((e) => {
        if (this.options.verifyRecall && e.type === "position")
          this.inspectSpeech(e);
        else onEvent(e);
      });
      if (this.options.verifyRecall)
        this.evidenceTimer = setInterval(() => this.inspectSpeech(), 150);
      this.captureStartedAt = performance.now();
      const mic = await engine.listen(this.session, {
        prepared,
        onLevel,
        onError,
      });
      this.mic = mic;
      this.release = undefined;
      if (this.closed) await mic.stop();
    } catch (error) {
      await this.dispose();
      throw error;
    }
  }
  async stop(): Promise<void> {
    clearInterval(this.evidenceTimer);
    if (this.mic) await this.mic.stop();
    else if (this.session?.state === "active") await this.session.end();
    this.inspectSpeech();
    if (
      !this.closed &&
      !this.audited &&
      this.options.verifyRecall &&
      this.session
    ) {
      this.audited = true;
      const audit = auditSelection(
        this.auditWords,
        this.session.evidence().flatMap((e) => e.phonemes),
        this.positions,
        this.auditPrefixes,
        this.surahWords,
      );
      audit.basmalah = inspectBasmalah(
        this.session.evidence().flatMap((e) => e.phonemes),
        this.basmalahWords,
      );
      if (audit.basmalah?.pending && !audit.basmalah.prefixComplete)
        audit.words = this.auditWords.map((w) => ({
          ...w,
          status: "unassessed",
          observed: "",
          confidence: 0,
        }));
      this.onAudit?.(audit);
    }
  }
  async dispose(): Promise<void> {
    this.closed = true;
    this.controller.abort();
    try {
      await this.stop();
    } catch {
      /* capture is stopped even if final inference failed */
    }
    try {
      await this.release?.();
    } catch {
      /* microphone permission may have been denied */
    }
    this.session?.dispose();
    await this.engine?.dispose();
  }
}
