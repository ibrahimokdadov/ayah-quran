import type { DecodedPhoneme, WordRef, PositionEvent } from "@tilawa/core";
import type { BasmalahProgress } from "./basmalah";

export interface AuditWord extends WordRef {
  forms: string[];
}
export interface AuditedWord extends WordRef {
  status: "supported" | "uncertain" | "omitted" | "unassessed";
  observed: string;
  confidence: number;
  reason?: "low-confidence" | "phonetic-mismatch";
  endMs?: number;
  startMs?: number;
  /** Separate spoken attempts, never transient partial decoder revisions. */
  attempts?: WordAttempt[];
}
export type WordAttempt = Pick<
  AuditedWord,
  "status" | "confidence" | "reason" | "startMs" | "endMs"
>;
export interface RecallAudit {
  words: AuditedWord[];
  error?: string;
  throughMs?: number;
  settledThroughMs?: number;
  basmalah?: BasmalahProgress;
}

/** Independent phoneme alignment. Position events never provide correctness credit.
 * Legal word forms come from the SDK's Hafs reference, including pause forms.
 * Every selected word participates; no free reference prefix can hide omissions.
 */
export function auditRecitation(
  words: AuditWord[],
  raw: DecodedPhoneme[],
  prefixes: string[] = [],
): RecallAudit {
  let heard = raw.filter((p) => p.p !== "|");
  // Only strip explicitly enumerated, exactly decoded introductory phrases.
  for (const prefix of [...prefixes].sort((a, b) => b.length - a.length)) {
    if (
      heard
        .slice(0, prefix.length)
        .map((p) => p.p)
        .join("") === prefix
    ) {
      heard = heard.slice(prefix.length);
      break;
    }
  }
  const empty = (): AuditedWord[] =>
    words.map((w) => ({
      ...w,
      status: "unassessed",
      observed: "",
      confidence: 0,
    }));
  if (!heard.length) return { words: empty() };
  const width = heard.length + 1;
  if (words.length * width > 3_000_000)
    return {
      words: empty(),
      error:
        "This check is too long for word verification. Retry a shorter ayah range.",
    };
  let previous = Float64Array.from({ length: width }, (_, j) => j);
  let bestPrefixCost = previous[width - 1];
  let completedWords = 0;
  const traces: { from: Int32Array; edits: Float64Array }[] = [];
  for (const word of words) {
    if (!word.forms.some(Boolean)) {
      traces.push({
        from: Int32Array.from({ length: width }, (_, j) => j),
        edits: new Float64Array(width),
      });
      continue;
    }
    const best = new Float64Array(width).fill(Infinity);
    const from = new Int32Array(width);
    const changes = new Float64Array(width);
    for (const form of word.forms.filter(Boolean)) {
      let row = previous.slice();
      let start = Int32Array.from({ length: width }, (_, j) => j);
      for (const phone of form) {
        const next = new Float64Array(width);
        const starts = new Int32Array(width);
        next[0] = row[0] + 1;
        starts[0] = start[0];
        for (let j = 1; j < width; j++) {
          const match = row[j - 1] + (phone === heard[j - 1].p ? 0 : 1);
          const deletion = row[j] + 1;
          const insertion = next[j - 1] + 1;
          if (match <= deletion && match <= insertion) {
            next[j] = match;
            starts[j] = start[j - 1];
          } else if (deletion <= insertion) {
            next[j] = deletion;
            starts[j] = start[j];
          } else {
            next[j] = insertion;
            starts[j] = starts[j - 1];
          }
        }
        row = next;
        start = starts;
      }
      for (let j = 0; j < width; j++)
        if (row[j] < best[j]) {
          best[j] = row[j];
          from[j] = start[j];
          changes[j] = row[j] - previous[start[j]];
        }
    }
    traces.push({ from, edits: changes });
    previous = best;
    if (best[width - 1] <= bestPrefixCost) {
      bestPrefixCost = best[width - 1];
      completedWords = traces.length;
    }
  }
  // Consume all speech while leaving an unrecited selection tail unassessed.
  let end = heard.length;
  const result = empty();
  for (let i = completedWords - 1; i >= 0; i--) {
    const trace = traces[i];
    const start = trace.from[end];
    const segment = heard.slice(start, end);
    const confidence = segment.length
      ? segment.reduce((sum, p) => sum + p.conf, 0) / segment.length
      : 0;
    const clear =
      segment.length > 0 &&
      confidence >= 0.8 &&
      segment.every(
        (p) => Number.isFinite(p.conf) && p.conf >= 0.5 && p.conf <= 1,
      );
    result[i] = {
      ...words[i],
      observed: segment.map((p) => p.p).join(""),
      confidence,
      reason:
        trace.edits[end] === 0
          ? clear
            ? undefined
            : "low-confidence"
          : "phonetic-mismatch",
      endMs:
        segment.at(-1)?.end === undefined
          ? undefined
          : segment.at(-1)!.end * 40,
      startMs:
        segment[0]?.start === undefined ? undefined : segment[0].start * 40,
      status:
        trace.edits[end] === 0 && clear
          ? "supported"
          : segment.length
            ? "uncertain"
            : "unassessed",
    };
    end = start;
  }
  // Charged leading insertions must also surface in the review. Otherwise DP
  // could discard a wrong opening phrase and award all later words full credit.
  if (end > 0 && result.length) {
    result[0].status = "uncertain";
    result[0].observed =
      heard
        .slice(0, end)
        .map((p) => p.p)
        .join("") + result[0].observed;
  }
  // A completely absent word before supported continuation is a possible
  // omission, not correct recall and not a diagnosis from silence alone.
  let continuation = false;
  for (let i = result.length - 1; i >= 0; i--) {
    if (result[i].status === "supported") continuation = true;
    else if (
      continuation &&
      !result[i].observed &&
      words[i].forms.some(Boolean)
    ) {
      result[i].status = "omitted";
      const next = result.slice(i + 1).find((w) => w.startMs !== undefined);
      result[i].endMs = next?.startMs;
    }
  }
  return {
    words: result,
    throughMs: (raw.at(-1)?.end ?? 0) * 40,
    settledThroughMs: (raw.filter((p) => p.p === "|").at(-1)?.end ?? -1) * 40,
  };
}

/** Confirmed changes of ayah split audio; they never certify any word. */
export function auditWithRepeats(
  words: AuditWord[],
  raw: DecodedPhoneme[],
  positions: PositionEvent[],
  prefixes: string[] = [],
  frameMs = 40,
  latestOnly = false,
): RecallAudit {
  if (!words.length) return { words: [] };
  const phones = raw.filter((p) => p.p !== "|");
  const starts = new Set<number>([0]);
  let offset = 0;
  for (const p of raw) {
    if (p.p === "|") starts.add(offset);
    else offset++;
  }
  const contextFrames = raw
    .filter(
      (p) =>
        (p as DecodedPhoneme & { contextBoundary?: boolean }).contextBoundary,
    )
    .map((p) => p.start);
  const cuts: { frame: number; ayah: number; word: number }[] = [];
  let previous: PositionEvent | undefined;
  for (const e of positions) {
    const c = e.observed[0];
    if (
      e.state !== "locked" ||
      e.hold ||
      e.spanHold ||
      e.relocated ||
      !c ||
      c.confidence <= 0
    )
      continue;
    const before = previous?.observed[0]?.word;
    if (
      before &&
      c.word.ayah !== before.ayah &&
      c.word.word === 1 &&
      c.cost > 0
    )
      continue;
    const target = words.filter(
      (w) => w.surah === c.word.surah && w.ayah === c.word.ayah,
    );
    const exact =
      Number.isFinite(c.confidence) &&
      c.confidence >= 0.8 &&
      c.confidence <= 1 &&
      c.cost === 0 &&
      c.per === 0;
    const phrase =
      c.span &&
      c.span.start.surah === c.word.surah &&
      c.span.start.ayah === c.word.ayah &&
      (c.word.word - c.span.start.word >= 2 ||
        (target.length === 2 && c.span.start.word === 1 && c.word.word === 2));
    const recentRepeat =
      before &&
      c.word.surah === before.surah &&
      c.word.ayah >= before.ayah - 2 &&
      (c.word.ayah < before.ayah ||
        (c.word.ayah === before.ayah &&
          (c.word.word < before.word ||
            contextFrames.some(
              (frame) =>
                frame * frameMs > previous!.timeMs &&
                frame * frameMs < e.timeMs &&
                (c.span?.start.word ?? c.word.word) <= before.word,
            ))));
    const jump =
      exact &&
      phrase &&
      target.length &&
      (before
        ? c.word.ayah < before.ayah || c.word.ayah > before.ayah + 1
        : c.word.ayah !== words[0].ayah);
    if (recentRepeat || jump) {
      const first = words.find(
        (w) =>
          w.surah === c.word.surah && w.ayah === c.word.ayah && w.word === 1,
      );
      let cut = -1;
      for (let at = 0; at < phones.length; at++) {
        if (!starts.has(at)) continue;
        if (
          phones[at].start * frameMs < (previous?.timeMs ?? 0) - 500 ||
          phones[at].start * frameMs > e.timeMs
        )
          continue;
        if (
          first?.forms.some(
            (form) =>
              form &&
              phones
                .slice(at, at + form.length)
                .map((p) => p.p)
                .join("") === form,
          )
        )
          cut = phones[at].start;
      }
      if (cut >= 0 && (!cuts.length || cut > cuts.at(-1)!.frame))
        cuts.push({ frame: cut, ayah: c.word.ayah, word: 1 });
    }
    previous = e;
  }
  // A failed attempt may never produce a position. Independently identify a
  // closed, exact, unique reread before aligning it with the earlier attempt.
  // No speech is discarded and shared phrases cannot choose a location.
  let contextStart = 0;
  for (const frame of contextFrames) {
    const speech = phones.filter(
      (p) => p.start >= contextStart && p.start < frame,
    );
    const text = speech.map((p) => p.p).join("");
    const matches: { first: AuditWord; last: AuditWord }[] = [];
    if (text)
      for (let start = 0; start < words.length; start++) {
        let offsets = new Set([0]);
        for (
          let end = start;
          end < words.length &&
          words[end].ayah === words[start].ayah &&
          offsets.size;
          end++
        ) {
          const next = new Set<number>();
          for (const offset of offsets)
            for (const form of words[end].forms.filter(Boolean))
              if (text.startsWith(form, offset)) next.add(offset + form.length);
          if (next.has(text.length))
            matches.push({ first: words[start], last: words[end] });
          offsets = new Set([...next].filter((n) => n < text.length));
        }
      }
    if (
      speech.length &&
      matches.length === 1 &&
      contextStart > 0 &&
      speech.every(
        (p) => Number.isFinite(p.conf) && p.conf >= 0.5 && p.conf <= 1,
      ) &&
      speech.reduce((sum, p) => sum + p.conf, 0) / speech.length >= 0.8
    ) {
      const { first: match, last } = matches[0];
      const currentAttempt = cuts
        .filter((c) => c.frame <= contextStart)
        .sort((a, b) => b.frame - a.frame)[0];
      const earlier = auditRecitation(
        currentAttempt
          ? words.filter(
              (w) =>
                w.ayah > currentAttempt.ayah ||
                (w.ayah === currentAttempt.ayah &&
                  w.word >= currentAttempt.word),
            )
          : words,
        raw.filter(
          (p) =>
            p.start >= (currentAttempt?.frame ?? 0) && p.start < contextStart,
        ),
        prefixes,
      );
      const repeated = earlier.words.some(
        (w) =>
          w.ayah === match.ayah &&
          w.status !== "unassessed" &&
          // A new fragment must overlap words already attempted. Hearing an
          // opening word, pausing, then continuing is still the same attempt.
          w.word >= match.word &&
          w.word <= last.word,
      );
      if (!repeated) {
        contextStart = frame;
        continue;
      }
      // Multiple words starting mid-ayah still assess the opening for omissions.
      cuts.push({
        frame: contextStart,
        ayah: match.ayah,
        word: match.word === last.word ? match.word : 1,
      });
      // Keep subsequent speech from being appended to the isolated retry.
      const next = words[words.indexOf(last) + 1];
      if (next && phones.some((p) => p.start >= frame))
        cuts.push({ frame, ayah: next.ayah, word: next.word });
    }
    contextStart = frame;
  }
  cuts.sort((a, b) => a.frame - b.frame);
  const uniqueCuts = cuts.filter(
    (c, i) => i === 0 || c.frame !== cuts[i - 1].frame,
  );
  if (!uniqueCuts.length) return auditRecitation(words, raw, prefixes);
  const boundaries = [
    { frame: 0, ayah: words[0].ayah, word: words[0].word },
    ...uniqueCuts,
    { frame: Infinity, ayah: 0, word: 0 },
  ];
  const merged = new Map<string, AuditedWord>();
  let latestWords: AuditedWord[] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const result = auditRecitation(
      words.filter(
        (w) =>
          w.ayah > boundaries[i].ayah ||
          (w.ayah === boundaries[i].ayah && w.word >= boundaries[i].word),
      ),
      raw.filter(
        (p) =>
          p.start >= boundaries[i].frame && p.start < boundaries[i + 1].frame,
      ),
      prefixes,
    );
    if (result.error) return result;
    if (i === boundaries.length - 2) latestWords = result.words;
    for (const w of result.words) {
      const key = `${w.surah}:${w.ayah}:${w.word}`;
      const previous = merged.get(key);
      if (w.status === "unassessed" && previous) continue;
      const attempts = previous?.attempts ?? [];
      if (w.status !== "unassessed")
        attempts.push({
          status: w.status,
          confidence: w.confidence,
          reason: w.reason,
          startMs: w.startMs,
          endMs: w.endMs,
        });
      merged.set(key, { ...w, attempts });
    }
  }
  return {
    words: latestOnly
      ? latestWords.map((w) => ({
          ...w,
          attempts: merged.get(`${w.surah}:${w.ayah}:${w.word}`)?.attempts,
        }))
      : [...merged.values()],
    throughMs: (raw.at(-1)?.end ?? 0) * 40,
    settledThroughMs: (raw.filter((p) => p.p === "|").at(-1)?.end ?? -1) * 40,
  };
}
