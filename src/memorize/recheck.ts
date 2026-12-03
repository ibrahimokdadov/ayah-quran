import { refKey, statusOf, type RecallSnapshot } from "./recall";
import type { RecallAudit } from "./audit";

export function recheckVerified(
  original: RecallSnapshot,
  retry: RecallSnapshot,
) {
  const expected = original.words.filter(
    (w) => w.ayah === retry.passage.fromAyah,
  );
  return !!(
    retry.auditComplete &&
    !retry.interrupted &&
    !retry.diagnostics?.error &&
    retry.passage.surah === original.passage.surah &&
    retry.passage.fromAyah === retry.passage.toAyah &&
    expected.length &&
    expected.length === retry.words.length &&
    expected.every((w) =>
      retry.words.some(
        (r) =>
          refKey(r) === refKey(w) &&
          r.verification === "supported" &&
          !r.hinted,
      ),
    ) &&
    retry.issues.every(
      (i) => i.recoveredAtMs !== undefined || i.verdict === "misheard",
    )
  );
}

export function recheckPlan(snapshot: RecallSnapshot) {
  return [...new Set(snapshot.words.map((w) => w.ayah))].flatMap((ayah) => {
    const words = snapshot.words.filter((w) => w.ayah === ayah);
    const issues = snapshot.issues.filter(
      (i) =>
        (i.skippedAyahs?.includes(ayah) || i.event.location.ayah === ayah) &&
        i.recoveredAtMs === undefined &&
        i.verdict !== "misheard" &&
        i.verdict !== "corrected",
    );
    const reason = issues.some((i) => i.skippedAyahs?.includes(ayah))
      ? "Skipped ayah"
      : issues.some((i) => i.source === "sequence")
        ? "Check the ayah order"
        : words.some((w) => statusOf(w, snapshot.issues) === "mistake")
          ? "Needs practice"
          : words.some((w) => w.hinted)
            ? "Try without a hint"
            : words.some((w) => statusOf(w, snapshot.issues) === "unclear")
              ? "Not clearly heard"
              : words.some((w) => w.verification !== "supported")
                ? "Not checked yet"
                : undefined;
    if (!reason) return [];
    const latest = snapshot.rechecks
      ?.filter((r) => r.passage.fromAyah === ayah)
      .at(-1);
    return [
      {
        ayah,
        reason,
        latest,
        verified: !!latest && recheckVerified(snapshot, latest),
      },
    ];
  });
}

export function addRecheck(
  original: RecallSnapshot,
  retry: RecallSnapshot,
): RecallSnapshot {
  const { rechecks: _nested, ...attempt } = structuredClone(retry);
  return { ...original, rechecks: [...(original.rechecks ?? []), attempt] };
}

/** Only independently verified, closed final-word evidence can end a capture. */
export function hasVerifiedEnding(
  snapshot: RecallSnapshot,
  audit: RecallAudit,
) {
  const last = snapshot.words.at(-1);
  if (
    !last ||
    audit.error ||
    snapshot.cursor !== snapshot.words.length - 1 ||
    ["wrong-passage", "checking-passage"].includes(snapshot.tracking)
  )
    return false;
  return audit.words.some(
    (w) =>
      refKey(w) === refKey(last) &&
      w.status === "supported" &&
      w.endMs !== undefined &&
      w.endMs <= (audit.settledThroughMs ?? -1) &&
      !audit.words.some((other) => (other.endMs ?? -1) > w.endMs!),
  );
}
