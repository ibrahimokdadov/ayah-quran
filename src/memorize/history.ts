import type { Passage } from "../lib/quran";
import { validRange } from "../listening/data";
import { summarize, type RecallSnapshot } from "./recall";
import { recheckPlan } from "./recheck";
export const HISTORY_KEY = "tilawa-memorization-checks.v1";
export interface SavedCheck {
  id: string;
  date: string;
  passage: Passage;
  summary: ReturnType<typeof summarize>;
  practiceAyahs: number[];
  interrupted: boolean;
  snapshot: RecallSnapshot;
}
export function readChecks(): { checks: SavedCheck[]; error: string } {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return { checks: [], error: "" };
    const value = JSON.parse(raw);
    if (
      !Array.isArray(value) ||
      value.some(
        (v) =>
          !v ||
          typeof v.id !== "string" ||
          !Number.isFinite(Date.parse(v.date)) ||
          !validRange(v.passage) ||
          !validSnapshot(v.snapshot) ||
          JSON.stringify(v.snapshot.passage) !== JSON.stringify(v.passage) ||
          !v.summary ||
          !Number.isInteger(v.summary.total) ||
          v.summary.total < 1 ||
          !Number.isInteger(v.summary.assessed) ||
          v.summary.assessed < 0 ||
          v.summary.assessed > v.summary.total ||
          !(
            v.summary.percent === null ||
            (Number.isInteger(v.summary.percent) &&
              v.summary.percent >= 0 &&
              v.summary.percent <= 100)
          ) ||
          !Array.isArray(v.practiceAyahs) ||
          v.practiceAyahs.some(
            (a: number) =>
              !Number.isInteger(a) ||
              a < v.passage.fromAyah ||
              a > v.passage.toAyah,
          ),
      )
    )
      throw new Error();
    // Older position-only checks have no phonetic audit and cannot retain a score.
    return {
      checks: value.map((c: SavedCheck) => ({
        ...c,
        summary: summarize(c.snapshot),
      })),
      error: "",
    };
  } catch {
    return {
      checks: [],
      error:
        "Previous checks could not be read. They have been kept untouched. You can still practise; new checks cannot be saved until browser storage is repaired.",
    };
  }
}
export function makeCheck(
  snapshot: RecallSnapshot,
  id: string,
  date = new Date().toISOString(),
): SavedCheck {
  return {
    id,
    date,
    passage: snapshot.passage,
    summary: summarize(snapshot),
    interrupted: snapshot.interrupted,
    snapshot: structuredClone(snapshot),
    practiceAyahs: recheckPlan(snapshot)
      .filter((r) => !r.verified)
      .map((r) => r.ayah),
  };
}

function validSnapshot(s: RecallSnapshot): boolean {
  if (
    !s ||
    !validRange(s.passage) ||
    !Array.isArray(s.words) ||
    !s.words.length ||
    !Array.isArray(s.issues) ||
    !Array.isArray(s.lagSamples) ||
    s.lagSamples.some((n) => !Number.isFinite(n)) ||
    typeof s.interrupted !== "boolean" ||
    (s.auditComplete !== undefined && typeof s.auditComplete !== "boolean") ||
    (s.rechecks !== undefined &&
      (!Array.isArray(s.rechecks) ||
        s.rechecks.some(
          (r) =>
            !r ||
            r.rechecks !== undefined ||
            !validSnapshot(r) ||
            r.passage.surah !== s.passage.surah ||
            r.passage.fromAyah !== r.passage.toAyah ||
            r.passage.fromAyah < s.passage.fromAyah ||
            r.passage.toAyah > s.passage.toAyah,
        )))
  )
    return false;
  if (
    s.diagnostics &&
    (![
      "audioSamples",
      "audibleSamples",
      "positions",
      "locked",
      "held",
      "outside",
      "accepted",
    ].every(
      (key) =>
        Number.isInteger(s.diagnostics![key as keyof typeof s.diagnostics]) &&
        Number(s.diagnostics![key as keyof typeof s.diagnostics]) >= 0,
    ) ||
      (s.diagnostics.error !== undefined &&
        typeof s.diagnostics.error !== "string"))
  )
    return false;
  const validRef = (w: { surah: number; ayah: number; word: number }) =>
    w &&
    w.surah === s.passage.surah &&
    Number.isInteger(w.ayah) &&
    w.ayah >= s.passage.fromAyah &&
    w.ayah <= s.passage.toAyah &&
    Number.isInteger(w.word) &&
    w.word > 0;
  return (
    s.words.every(
      (w) =>
        validRef(w) &&
        typeof w.text === "string" &&
        typeof w.seen === "boolean" &&
        typeof w.hinted === "boolean" &&
        (w.revealed === undefined || typeof w.revealed === "boolean") &&
        (w.verificationAttempts === undefined ||
          (Array.isArray(w.verificationAttempts) &&
            w.verificationAttempts.every(
              (a) =>
                ["supported", "uncertain", "omitted", "unassessed"].includes(
                  a.status,
                ) &&
                Number.isFinite(a.confidence) &&
                (a.startMs === undefined || Number.isFinite(a.startMs)) &&
                (a.endMs === undefined || Number.isFinite(a.endMs)),
            ))) &&
        [undefined, "supported", "uncertain", "omitted", "unassessed"].includes(
          w.verification,
        ),
    ) &&
    s.issues.every(
      (i) =>
        i &&
        typeof i.key === "string" &&
        i.event?.type === "checker" &&
        validRef(i.event.location) &&
        ["suspected", "confirmed", "resolved", "uncertain"].includes(
          i.event.state,
        ) &&
        [undefined, "mistake", "corrected", "misheard"].includes(i.verdict) &&
        [undefined, "verification", "sequence"].includes(i.source) &&
        (i.recoveredAtMs === undefined || Number.isFinite(i.recoveredAtMs)) &&
        (i.skippedAyahs === undefined ||
          (Array.isArray(i.skippedAyahs) &&
            i.skippedAyahs.length > 0 &&
            i.skippedAyahs.every(
              (a) =>
                Number.isInteger(a) &&
                a >= s.passage.fromAyah &&
                a <= s.passage.toAyah,
            ))) &&
        (i.detected === undefined ||
          (Number.isInteger(i.detected.surah) &&
            i.detected.surah >= 1 &&
            i.detected.surah <= 114 &&
            Number.isInteger(i.detected.ayah) &&
            i.detected.ayah > 0 &&
            Number.isInteger(i.detected.word) &&
            i.detected.word > 0)),
    )
  );
}
