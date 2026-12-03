import type { EngineEvent, CheckerEvent, WordRef } from "@tilawa/core";
import type { Passage, Quran } from "../lib/quran";
import type { RecallAudit, AuditedWord } from "./audit";

export type Verdict = "mistake" | "corrected" | "misheard";
export type WordStatus =
  "unaided" | "hint" | "mistake" | "corrected" | "unclear" | "unassessed";
export interface RecallWord extends WordRef {
  text: string;
  seen: boolean;
  hinted: boolean;
  pageHint?: boolean;
  /** Visibility on the current pass; cumulative `seen` is kept for review. */
  revealed?: boolean;
  verification?: AuditedWord["status"];
  auditReason?: AuditedWord["reason"];
  auditConfidence?: number;
  verificationAttempts?: import("./audit").WordAttempt[];
}
export interface Issue {
  key: string;
  event: CheckerEvent;
  verdict?: Verdict;
  source?: "verification" | "sequence";
  detected?: WordRef;
  /** A later independent word audit verified this location. */
  recoveredAtMs?: number;
  skippedAyahs?: number[];
}
export interface RecallSnapshot {
  passage: Passage;
  words: RecallWord[];
  issues: Issue[];
  cursor: number;
  tracking: string;
  firstMatchMs?: number;
  lagSamples: number[];
  interrupted: boolean;
  auditComplete?: boolean;
  /** Separate focused attempts; the original recall result is never overwritten. */
  rechecks?: RecallSnapshot[];
  liveFeedback?: {
    kind: "omitted" | "mismatch" | "uncertain";
    location: WordRef;
    timeMs: number;
  };
  lastVerifiedMs?: number;
  lastRecovery?: { location: WordRef; timeMs: number };
  basmalah?: RecallAudit["basmalah"];
  navigation?: {
    kind:
      "repeat" | "jump" | "outside-selection" | "different-surah" | "checking";
    detected: WordRef;
    from: WordRef;
    expected: WordRef;
    timeMs: number;
  };
  diagnostics?: {
    audioSamples: number;
    audibleSamples: number;
    positions: number;
    locked: number;
    held: number;
    outside: number;
    accepted: number;
    error?: string;
  };
}
export const refKey = (r: WordRef) => `${r.surah}:${r.ayah}:${r.word}`;
export function skippedAyahLabel(ayahs: number[]): string {
  const ranges: string[] = [];
  for (let i = 0; i < ayahs.length; i++) {
    const start = ayahs[i];
    while (i + 1 < ayahs.length && ayahs[i + 1] === ayahs[i] + 1) i++;
    ranges.push(start === ayahs[i] ? `${start}` : `${start}–${ayahs[i]}`);
  }
  return `${ayahs.length === 1 ? "Skipped ayah" : "Skipped ayahs"} ${ranges.join(", ")}`;
}
export function statusOf(word: RecallWord, issues: Issue[]): WordStatus {
  if (word.hinted) return "hint";
  const relevant = issues.filter(
    (i) =>
      (refKey(i.event.location) === refKey(word) ||
        i.skippedAyahs?.includes(word.ayah)) &&
      i.verdict !== "misheard",
  );
  if (
    relevant.some(
      (i) => i.verdict === "mistake" && i.recoveredAtMs === undefined,
    )
  )
    return "mistake";
  if (relevant.some((i) => i.verdict === "corrected")) return "corrected";
  if (
    relevant.length &&
    relevant.every((i) => i.recoveredAtMs !== undefined) &&
    word.verification === "supported"
  )
    return "corrected";
  if (relevant.length) return "unclear";
  return word.verification === "supported"
    ? "unaided"
    : word.verification === "uncertain" || word.verification === "omitted"
      ? "unclear"
      : "unassessed";
}
export function summarize(s: RecallSnapshot) {
  const counts: Record<WordStatus, number> = {
    unaided: 0,
    hint: 0,
    mistake: 0,
    corrected: 0,
    unclear: 0,
    unassessed: 0,
  };
  s.words.forEach((w) => counts[statusOf(w, s.issues)]++);
  const assessed =
    counts.unaided + counts.hint + counts.mistake + counts.corrected;
  const pendingFirstAttempt = s.words.filter((w) =>
    s.issues.some(
      (i) =>
        refKey(i.event.location) === refKey(w) &&
        i.source !== "sequence" &&
        i.recoveredAtMs !== undefined &&
        i.verdict === undefined,
    ),
  ).length;
  return {
    ...counts,
    assessed,
    total: s.words.length,
    verified: s.words.filter((w) => w.verification === "supported").length,
    pendingFirstAttempt,
    pendingRecognition: s.words.filter(
      (w) =>
        statusOf(w, s.issues) === "unclear" && w.verification !== "supported",
    ).length,
    pendingSequence: s.issues.filter(
      (i) =>
        i.source === "sequence" &&
        i.verdict === undefined &&
        i.recoveredAtMs === undefined,
    ).length,
    percent:
      s.auditComplete &&
      assessed &&
      counts.unclear === 0 &&
      pendingFirstAttempt === 0
        ? Math.floor((100 * counts.unaided) / s.words.length)
        : null,
    coverage: s.words.length
      ? Math.round((100 * assessed) / s.words.length)
      : 0,
  };
}
export class RecallTracker {
  readonly snapshot: RecallSnapshot;
  private indices = new Map<string, number>();
  private pendingStart?: { index: number; timeMs: number };
  private outsideCandidate?: { ref: WordRef; timeMs: number };
  private sequenceIssue?: Issue;
  private hasLiveAudit = false;
  private liveSupported = new Set<string>();
  private lastLocated?: { ref: WordRef; timeMs: number };
  private verifiedStartsAt = new Map<string, number>();
  private verifiedWordsAt = new Map<string, number>();
  constructor(
    private quran: Quran,
    passage: Passage,
  ) {
    const words: RecallWord[] = [];
    for (let a = passage.fromAyah; a <= passage.toAyah; a++) {
      const row = quran.ayah(passage.surah, a)!;
      row.wordRanges.forEach(([from, to], i) =>
        words.push({
          surah: passage.surah,
          ayah: a,
          word: i + 1,
          text: row.text_uthmani.slice(from, to),
          seen: false,
          hinted: false,
          revealed: false,
        }),
      );
    }
    words.forEach((w, i) => this.indices.set(refKey(w), i));
    this.snapshot = {
      passage: { ...passage },
      words,
      issues: [],
      cursor: -1,
      tracking: "acquiring",
      lagSamples: [],
      interrupted: false,
      diagnostics: {
        audioSamples: 0,
        audibleSamples: 0,
        positions: 0,
        locked: 0,
        held: 0,
        outside: 0,
        accepted: 0,
      },
    };
  }
  accept(event: EngineEvent, elapsedMs: number, lag?: number) {
    const s = this.snapshot;
    if (event.type === "position") {
      s.tracking = this.sequenceIssue ? "wrong-passage" : event.state;
      const d = s.diagnostics!;
      d.positions++;
      if (event.state === "locked") d.locked++;
      if (event.hold || event.spanHold || event.relocated) d.held++;
      const c = event.observed[0];
      if (
        event.state !== "locked" ||
        event.hold ||
        event.spanHold ||
        event.relocated ||
        !c ||
        !Number.isFinite(c.confidence) ||
        // The SDK's locked state already applies its fit/separation decision.
        // Confidence is an alignment score, not a probability of correctness.
        // A second 0.8 cutoff discarded valid locked positions in normal speech.
        c.confidence <= 0 ||
        c.confidence > 1
      )
        return;
      const current = s.words[Math.max(0, s.cursor)];
      const expected = s.words[Math.min(s.cursor + 1, s.words.length - 1)];
      const inSelection = this.indices.has(refKey(c.word));
      const exact = c.confidence >= 0.8 && c.cost === 0 && c.per === 0;
      const substantial =
        c.span &&
        c.span.start.surah === c.word.surah &&
        c.span.start.ayah === c.word.ayah &&
        (c.word.word - c.span.start.word >= 2 ||
          (c.span.start.word === 1 &&
            c.word.word === 2 &&
            this.quran.ayah(c.word.surah, c.word.ayah)?.wordRanges.length ===
              2));
      const away =
        c.word.surah !== s.passage.surah ||
        c.word.ayah < Math.max(s.passage.fromAyah, current.ayah - 2) ||
        c.word.ayah > Math.min(s.passage.toAyah, current.ayah + 1);
      if (away) {
        d.outside++;
        s.tracking = this.sequenceIssue ? "wrong-passage" : "checking-passage";
        const previous = this.outsideCandidate;
        const repeated =
          previous &&
          previous.ref.surah === c.word.surah &&
          previous.ref.ayah === c.word.ayah &&
          previous.ref.word !== c.word.word &&
          event.timeMs >= previous.timeMs &&
          event.timeMs - previous.timeMs <= 5000;
        if (exact && (substantial || repeated)) {
          s.navigation = {
            kind: inSelection
              ? "jump"
              : c.word.surah === s.passage.surah
                ? "outside-selection"
                : "different-surah",
            detected: c.word,
            from: current,
            expected,
            timeMs: event.timeMs,
          };
          s.liveFeedback = undefined;
          s.tracking = inSelection ? "locked" : "wrong-passage";
          if (
            (!inSelection && !this.sequenceIssue) ||
            (inSelection &&
              !s.issues.some(
                (i) =>
                  i.source === "sequence" && i.event.timeMs === event.timeMs,
              ))
          ) {
            const issue: Issue = {
              key: `sequence:${event.timeMs}`,
              source: "sequence",
              detected: c.word,
              event: {
                type: "checker",
                v: 1,
                id: `sequence:${event.timeMs}`,
                timeMs: event.timeMs,
                state: "confirmed",
                errorClass: "skipped_passage",
                location: {
                  surah: expected.surah,
                  ayah: expected.ayah,
                  word: expected.word,
                },
                confidence: c.confidence,
              },
            };
            s.issues.push(issue);
            if (!inSelection) this.sequenceIssue = issue;
          }
        } else {
          s.navigation = {
            kind: "checking",
            detected: c.word,
            from: current,
            expected,
            timeMs: event.timeMs,
          };
        }
        if (exact)
          this.outsideCandidate = { ref: c.word, timeMs: event.timeMs };
        if (!inSelection || !(exact && (substantial || repeated))) return;
      }
      this.outsideCandidate = undefined;
      if (
        this.sequenceIssue &&
        (!this.hasLiveAudit || this.liveSupported.has(refKey(c.word)))
      ) {
        this.sequenceIssue.event.state = "resolved";
        this.sequenceIssue = undefined;
        s.tracking = event.state;
      }
      const index = this.indices.get(refKey(c.word));
      if (index === undefined) {
        d.outside++;
        return;
      }
      if (
        this.hasLiveAudit &&
        !this.liveSupported.has(refKey(c.word)) &&
        !(c.confidence >= 0.8 && c.cost === 0 && c.per === 0)
      ) {
        if (!this.sequenceIssue) s.tracking = "checking-word";
        return;
      }
      if (
        s.navigation &&
        ["checking", "different-surah", "outside-selection"].includes(
          s.navigation.kind,
        ) &&
        event.timeMs > s.navigation.timeMs &&
        (!this.hasLiveAudit || this.liveSupported.has(refKey(c.word)))
      ) {
        // A return can land on the same visible word. Clearing navigation only
        // when the cursor moved left left old outside-ayah warnings on screen.
        s.navigation = undefined;
        s.tracking = event.state;
      }
      // A noisy match to only the first word of another ayah can be the local
      // tracker drifting forward during a repeat. Wait for continuation there.
      if (
        s.cursor >= 0 &&
        s.words[s.cursor].ayah !== c.word.ayah &&
        c.word.word === 1 &&
        c.cost > 0
      ) {
        this.pendingStart = { index, timeMs: event.timeMs };
        return;
      }
      const pending = this.pendingStart;
      const clear = c.confidence >= 0.8 && c.cost === 0 && c.per === 0;
      if (clear && substantial)
        this.noteSkippedAyahs(c.word, event.timeMs, c.confidence);
      this.lastLocated = { ref: c.word, timeMs: event.timeMs };
      this.pendingStart = undefined;
      // Following is a live position, not the furthest point reached. A repeat
      // starts a fresh hidden pass while keeping the session's review evidence.
      if (index < s.cursor)
        s.words.forEach((w) => {
          w.revealed = false;
        });
      if (!away && (index < s.cursor || c.word.ayah !== current.ayah)) {
        if (index < s.cursor) {
          s.navigation = {
            kind: "repeat",
            detected: c.word,
            from: current,
            expected,
            timeMs: event.timeMs,
          };
          s.liveFeedback = undefined;
        } else if (
          s.navigation?.kind === "checking" ||
          s.navigation?.kind === "different-surah" ||
          s.navigation?.kind === "outside-selection"
        ) {
          s.navigation = undefined;
        }
      }
      s.cursor = index;
      if (
        pending &&
        pending.index < index &&
        s.words[pending.index].ayah === c.word.ayah &&
        event.timeMs >= pending.timeMs &&
        event.timeMs - pending.timeMs <= 4000 &&
        !s.issues.some(
          (i) => refKey(i.event.location) === refKey(s.words[pending.index]),
        )
      ) {
        s.words[pending.index].seen = true;
        if (
          clear &&
          (!this.hasLiveAudit ||
            this.liveSupported.has(refKey(s.words[pending.index])))
        )
          s.words[pending.index].revealed = true;
      }
      if (
        s.issues.some(
          (i) =>
            refKey(i.event.location) === refKey(c.word) &&
            i.event.state !== "resolved",
        )
      )
        return;
      // First lock can arrive several words into the ayah. Recover its earlier
      // words only when the SDK alignment reports an exact observed span.
      // Nonzero/missing PER, held and relocated spans cannot justify gap filling.
      const start = c.span && this.indices.get(refKey(c.span.start));
      if (
        start !== undefined &&
        start <= index &&
        clear &&
        refKey(c.span.end) === refKey(c.word) &&
        c.per === 0 &&
        c.cost === 0 &&
        !s.issues.some((i) => {
          const at = this.indices.get(refKey(i.event.location));
          return at !== undefined && at >= start && at <= index;
        })
      ) {
        for (let at = start; at <= index; at++) {
          s.words[at].seen = true;
          if (!this.hasLiveAudit || this.liveSupported.has(refKey(s.words[at])))
            s.words[at].revealed = true;
        }
      }
      // Otherwise only the explicitly observed endpoint; never use expected.
      s.words[index].seen = true;
      if (
        clear &&
        (!this.hasLiveAudit || this.liveSupported.has(refKey(s.words[index])))
      )
        s.words[index].revealed = true;
      d.accepted++;
      s.firstMatchMs ??= elapsedMs;
      if (lag !== undefined && Number.isFinite(lag))
        s.lagSamples.push(Math.max(0, lag));
    } else if (
      event.type === "checker" &&
      this.indices.has(refKey(event.location))
    ) {
      // Preserve separate recitations of a word; a later repeat cannot erase an earlier slip.
      const key = `${event.id}:${event.occurrence ?? 1}`;
      const existing = s.issues.find((i) => i.key === key);
      if (existing) existing.event = { ...event };
      else s.issues.push({ key, event: { ...event } });
      if (event.state === "confirmed")
        s.liveFeedback = {
          kind: event.errorClass === "omitted_word" ? "omitted" : "mismatch",
          location: event.location,
          timeMs: event.timeMs,
        };
      else if (event.state === "uncertain")
        s.liveFeedback = {
          kind: "uncertain",
          location: event.location,
          timeMs: event.timeMs,
        };
      else if (
        event.state === "resolved" &&
        s.liveFeedback &&
        refKey(s.liveFeedback.location) === refKey(event.location)
      )
        s.liveFeedback = undefined;
    }
  }
  applyAudit(audit: RecallAudit) {
    const s = this.snapshot;
    s.auditComplete = !audit.error;
    if (audit.error) s.diagnostics!.error = audit.error;
    if (audit.basmalah) s.basmalah = audit.basmalah;
    for (const result of audit.words) {
      const at = this.indices.get(refKey(result));
      if (at === undefined) continue;
      s.words[at].verification = result.status;
      s.words[at].auditReason = result.reason;
      s.words[at].auditConfidence = result.confidence;
      s.words[at].verificationAttempts = result.attempts;
      this.recordRecovery(result);
      if (result.status === "supported") s.words[at].seen = true;
      if (
        (result.status === "uncertain" || result.status === "omitted") &&
        !s.issues.some((i) => refKey(i.event.location) === refKey(result))
      ) {
        s.issues.push({
          key: `verification:${refKey(result)}`,
          source: "verification",
          event: {
            type: "checker",
            v: 1,
            id: `verification:${refKey(result)}`,
            timeMs: result.endMs ?? 0,
            state: "uncertain",
            errorClass:
              result.status === "omitted" ? "omitted_word" : "wrong_word",
            location: {
              surah: result.surah,
              ayah: result.ayah,
              word: result.word,
            },
            confidence: result.confidence,
          },
        });
      }
    }
  }
  private noteSkippedAyahs(
    detected: WordRef,
    timeMs: number,
    confidence: number,
  ) {
    const s = this.snapshot,
      before = this.lastLocated;
    if (
      detected.surah !== s.passage.surah ||
      (before && detected.ayah <= before.ref.ayah)
    )
      return;
    const skippedAyahs: number[] = [];
    for (
      let ayah = before ? before.ref.ayah + 1 : s.passage.fromAyah;
      ayah < detected.ayah;
      ayah++
    ) {
      if (
        s.words.some(
          (w) =>
            w.ayah === ayah &&
            (this.verifiedWordsAt.get(refKey(w)) ?? -1) >=
              (before?.timeMs ?? 0),
        )
      )
        continue;
      skippedAyahs.push(ayah);
    }
    if (!skippedAyahs.length) return;
    const location = { surah: s.passage.surah, ayah: skippedAyahs[0], word: 1 };
    const existing = s.issues.find(
      (i) => i.source === "sequence" && i.event.timeMs === timeMs,
    );
    if (existing) {
      existing.skippedAyahs = skippedAyahs;
      existing.event.location = location;
    } else
      s.issues.push({
        key: `sequence:${timeMs}`,
        source: "sequence",
        detected,
        skippedAyahs,
        event: {
          type: "checker",
          v: 1,
          id: `sequence:${timeMs}`,
          timeMs,
          state: "confirmed",
          errorClass: "skipped_passage",
          location,
          confidence,
        },
      });
  }
  private recordRecovery(result: AuditedWord) {
    const attempts = result.attempts ?? [];
    const later = attempts.at(-1);
    if (["uncertain", "omitted"].includes(result.status)) {
      for (const issue of this.snapshot.issues) {
        if (
          issue.source === "verification" &&
          refKey(issue.event.location) === refKey(result) &&
          issue.recoveredAtMs !== undefined &&
          (result.endMs ?? Infinity) > issue.recoveredAtMs
        ) {
          issue.recoveredAtMs = undefined;
          issue.event.state = "uncertain";
          issue.event.timeMs = result.endMs ?? issue.event.timeMs;
        }
      }
    }
    if (later?.status === "supported") {
      const earlier = attempts.find(
        (a) =>
          ["uncertain", "omitted"].includes(a.status) &&
          a.endMs !== undefined &&
          later.startMs !== undefined &&
          a.endMs <= later.startMs,
      );
      if (
        earlier &&
        !this.snapshot.issues.some(
          (i) =>
            refKey(i.event.location) === refKey(result) &&
            i.source === "verification",
        )
      ) {
        this.snapshot.issues.push({
          key: `verification:${refKey(result)}`,
          source: "verification",
          event: {
            type: "checker",
            v: 1,
            id: `verification:${refKey(result)}`,
            timeMs: earlier.endMs!,
            state: "uncertain",
            errorClass:
              earlier.status === "omitted" ? "omitted_word" : "wrong_word",
            location: {
              surah: result.surah,
              ayah: result.ayah,
              word: result.word,
            },
            confidence: earlier.confidence,
          },
        });
      }
    }
    if (
      result.status !== "supported" ||
      result.startMs === undefined ||
      result.endMs === undefined
    )
      return;
    this.verifiedWordsAt.set(
      refKey(result),
      Math.max(this.verifiedWordsAt.get(refKey(result)) ?? -1, result.endMs),
    );
    this.verifiedStartsAt.set(
      refKey(result),
      Math.max(this.verifiedStartsAt.get(refKey(result)) ?? -1, result.startMs),
    );
    for (const issue of [...this.snapshot.issues]) {
      if (issue.recoveredAtMs !== undefined) continue;
      if (issue.skippedAyahs?.length) {
        if (!issue.skippedAyahs.includes(result.ayah)) continue;
        const complete = this.snapshot.words
          .filter((w) => w.ayah === result.ayah)
          .every(
            (w) =>
              (this.verifiedStartsAt.get(refKey(w)) ?? -1) > issue.event.timeMs,
          );
        if (!complete) continue;
        if (issue.skippedAyahs.length > 1) {
          const recovered = structuredClone(issue);
          recovered.key += `:recovered:${result.ayah}`;
          recovered.event.id = recovered.key;
          recovered.skippedAyahs = [result.ayah];
          recovered.event.location = {
            surah: result.surah,
            ayah: result.ayah,
            word: 1,
          };
          recovered.recoveredAtMs = result.endMs;
          recovered.event.state = "resolved";
          this.snapshot.issues.push(recovered);
          issue.skippedAyahs = issue.skippedAyahs.filter(
            (a) => a !== result.ayah,
          );
          issue.event.location = {
            ...issue.event.location,
            ayah: issue.skippedAyahs[0],
          };
          this.snapshot.lastRecovery = {
            location: recovered.event.location,
            timeMs: result.endMs,
          };
          continue;
        }
      }
      const matching =
        !!issue.skippedAyahs?.length ||
        refKey(issue.event.location) === refKey(result);
      if (
        matching &&
        result.startMs > issue.event.timeMs &&
        issue.recoveredAtMs === undefined
      ) {
        issue.recoveredAtMs = result.endMs;
        issue.event.state = "resolved";
        if (issue === this.sequenceIssue) {
          this.sequenceIssue = undefined;
          this.snapshot.tracking = "locked";
          this.snapshot.navigation = undefined;
        }
        this.snapshot.lastRecovery = {
          location: {
            surah: result.surah,
            ayah: result.ayah,
            word: result.word,
          },
          timeMs: result.endMs,
        };
      }
    }
  }
  previewAudit(audit: RecallAudit) {
    if (audit.error) return;
    this.hasLiveAudit = true;
    if (audit.basmalah) this.snapshot.basmalah = audit.basmalah;
    this.liveSupported = new Set(
      audit.words.filter((w) => w.status === "supported").map(refKey),
    );
    for (const w of audit.words) {
      const at = this.indices.get(refKey(w));
      if (
        at !== undefined &&
        !this.snapshot.words[at].hinted &&
        ["uncertain", "omitted"].includes(w.status) &&
        w.endMs !== undefined &&
        w.endMs <= (audit.settledThroughMs ?? -1)
      ) {
        // A revised/failed current reading must not retain an earlier green
        // reveal. Keep cumulative evidence for the final attempt history.
        this.snapshot.words[at].revealed = false;
      }
      // An unfinished exact prefix cannot resolve a previous warning.
      if (
        w.status === "supported" &&
        w.endMs !== undefined &&
        w.endMs <= (audit.settledThroughMs ?? -1)
      )
        this.recordRecovery(w);
    }
    // A shared word (or an unfinished prefix of one) cannot choose the next
    // ayah. Require its closed opening word or two closed supported words;
    // a confirmed location can still move directly before this preview.
    const canAdvanceAyah = (ayah: number) => {
      const closed = audit.words.filter(
        (w) =>
          w.ayah === ayah &&
          w.status === "supported" &&
          w.endMs !== undefined &&
          w.endMs <= (audit.settledThroughMs ?? -1),
      );
      return closed.some((w) => w.word === 1) || closed.length >= 2;
    };
    for (const word of audit.words) {
      const at = this.indices.get(refKey(word));
      const currentAyah =
        this.snapshot.words[Math.max(0, this.snapshot.cursor)].ayah;
      if (
        at === undefined ||
        word.ayah > currentAyah + 1 ||
        (word.ayah > currentAyah && !canAdvanceAyah(word.ayah)) ||
        word.status !== "supported" ||
        this.snapshot.issues.some(
          (i) =>
            refKey(i.event.location) === refKey(word) &&
            i.event.state !== "resolved" &&
            i.source !== "sequence",
        )
      )
        continue;
      this.snapshot.words[at].seen = true;
      this.snapshot.words[at].revealed = true;
      this.snapshot.lastVerifiedMs = Math.max(
        this.snapshot.lastVerifiedMs ?? 0,
        word.endMs ?? 0,
      );
      this.snapshot.cursor = Math.max(this.snapshot.cursor, at);
    }
    const now = audit.throughMs ?? 0;
    const problem = [...audit.words].reverse().find((w, reverseIndex) => {
      const i = audit.words.length - 1 - reverseIndex;
      const at = this.indices.get(refKey(w));
      if (
        at === undefined ||
        w.ayah >
          this.snapshot.words[Math.max(0, this.snapshot.cursor)].ayah + 1 ||
        (w.ayah > this.snapshot.words[Math.max(0, this.snapshot.cursor)].ayah &&
          !canAdvanceAyah(w.ayah)) ||
        !["uncertain", "omitted"].includes(w.status)
      )
        return false;
      const later = audit.words
        .slice(i + 1)
        .some((n) => n.status === "supported");
      return (
        later ||
        (w.endMs !== undefined &&
          w.endMs <= (audit.settledThroughMs ?? -1) &&
          now - w.endMs >= 200)
      );
    });
    if (problem)
      this.snapshot.liveFeedback = {
        kind:
          problem.status === "omitted"
            ? "omitted"
            : problem.reason === "phonetic-mismatch"
              ? "mismatch"
              : "uncertain",
        location: {
          surah: problem.surah,
          ayah: problem.ayah,
          word: problem.word,
        },
        timeMs: problem.endMs ?? now,
      };
    else if (
      this.snapshot.liveFeedback &&
      this.liveSupported.has(refKey(this.snapshot.liveFeedback.location))
    )
      this.snapshot.liveFeedback = undefined;
  }
  audio(db: number) {
    const d = this.snapshot.diagnostics!;
    d.audioSamples++;
    if (Number.isFinite(db) && db > -55) d.audibleSamples++;
  }
  showPage(words: readonly WordRef[], recognised: ReadonlySet<string>) {
    for (const ref of words) {
      const index = this.indices.get(refKey(ref));
      if (index === undefined || recognised.has(refKey(ref))) continue;
      const word = this.snapshot.words[index];
      if (!word.hinted) {
        word.hinted = true;
        word.pageHint = true;
      }
    }
  }
  hint(location?: WordRef): RecallWord | undefined {
    const s = this.snapshot;
    const index = location
      ? (this.indices.get(refKey(location)) ?? -1)
      : s.words.findIndex((w, i) => i > s.cursor && !w.revealed);
    if (index < 0) return;
    s.words[index].pageHint = false;
    s.words[index].hinted = true;
    s.words[index].revealed = true;
    s.cursor = index;
    return s.words[index];
  }
  copy(): RecallSnapshot {
    return structuredClone(this.snapshot);
  }
}

/** Explain a failed capture without presenting it as poor memorization. */
export function captureProblem(s: RecallSnapshot): string | null {
  const d = s.diagnostics;
  if (d?.error) return d.error;
  if (s.words.some((w) => w.seen)) return null;
  if (s.basmalah?.complete)
    return "The basmalah was recognized. Recite your selected ayahs to assess memorization.";
  if (!d)
    return "No words were recognised in this check. Try the passage again.";
  if (!d.audioSamples)
    return "The microphone did not deliver audio. Check the browser’s microphone input, then retry.";
  if (!d.audibleSamples)
    return "The microphone was too quiet to assess. Check the selected microphone or move closer, then retry.";
  if (d.outside)
    return "Sound was received, but the recognised words were outside your selection. Check the surah and ayah range, then retry.";
  if (s.issues.length)
    return "The listener flagged possible slips but could not confirm unaided words. Review the suggestions below or try again.";
  return "Sound was received, but the listener could not match this passage reliably. Try reciting the full ayah continuously, without waiting for each word to appear.";
}
export function timing(s: RecallSnapshot) {
  const values = [...s.lagSamples].sort((a, b) => a - b);
  return {
    median: values.length
      ? Math.round(values[Math.floor((values.length - 1) * 0.5)])
      : null,
    p95: values.length
      ? Math.round(values[Math.ceil(values.length * 0.95) - 1])
      : null,
  };
}
