import { recheckVerified } from "./recheck";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Mic } from "lucide-react";
import {
  refKey,
  skippedAyahLabel,
  type RecallSnapshot,
  type Verdict,
} from "./recall";

export default function SlipReview({
  result,
  onVerdict,
  onRetry,
}: {
  result: RecallSnapshot;
  onVerdict: (key: string, verdict: Verdict) => void;
  onRetry: (ayah: number) => void;
}) {
  const [index, setIndex] = useState(0);
  const verified = new Set<number>();
  const latest = new Map(
    result.rechecks?.map((r) => [r.passage.fromAyah, r] as const),
  );
  for (const [ayah, attempt] of latest)
    if (recheckVerified(result, attempt)) verified.add(ayah);
  const pending = result.issues.flatMap((i) => {
    if (i.verdict !== undefined || i.recoveredAtMs !== undefined) return [];
    if (!i.skippedAyahs?.length) return [i];
    const remaining = i.skippedAyahs.filter((a) => !verified.has(a));
    return remaining.length
      ? [
          {
            ...i,
            skippedAyahs: remaining,
            event: {
              ...i.event,
              location: { ...i.event.location, ayah: remaining[0] },
            },
          },
        ]
      : [];
  });
  const reviewed = result.issues.filter(
    (i) => i.verdict !== undefined || i.recoveredAtMs !== undefined,
  );
  const at = Math.min(index, Math.max(0, pending.length - 1));
  const issue = pending[at];
  const label = issue?.skippedAyahs?.length
    ? skippedAyahLabel(issue.skippedAyahs)
    : issue?.source === "sequence"
      ? issue.detected?.surah === result.passage.surah
        ? "Ayah sequence changed"
        : "Different passage detected"
      : issue?.event.errorClass === "omitted_word"
        ? "Possible missing word"
        : "Word needs another try";
  return (
    <details className="m-section m-review-detail m-slip-review">
      <summary>
        Review possible slips <span>{pending.length} to review</span>
      </summary>
      {issue ? (
        <article className="m-slip-focus">
          <div className="m-slip-toolbar">
            <p className="m-eyebrow">
              AYAH {issue.event.location.ayah} · WORD{" "}
              {issue.event.location.word}
            </p>
            <span>
              {at + 1} of {pending.length}
            </span>
          </div>
          <h2>{label}</h2>
          <p className="m-slip-context" lang="ar" dir="rtl">
            {result.words
              .filter((w) => w.ayah === issue.event.location.ayah)
              .map((w) => (
                <span
                  key={refKey(w)}
                  className={
                    refKey(w) === refKey(issue.event.location) ||
                    issue.skippedAyahs?.includes(w.ayah)
                      ? "m-slip-mark"
                      : undefined
                  }
                >
                  {w.text}{" "}
                </span>
              ))}
          </p>
          <p className="m-note">
            Recite this ayah again to check the marked words.
          </p>
          <button
            className="m-primary"
            onClick={() => onRetry(issue.event.location.ayah)}
          >
            <Mic size={16} /> Recite this ayah
          </button>
          <details className="m-slip-decisions">
            <summary>Was the feedback wrong?</summary>
            <div className="m-decisions">
              {(
                [
                  ["mistake", "Practise this"],
                  ["corrected", "I corrected myself"],
                  ["misheard", "The app misheard"],
                ] as const
              ).map(([verdict, text]) => (
                <button
                  key={verdict}
                  onClick={() => onVerdict(issue.key, verdict)}
                >
                  {text}
                </button>
              ))}
            </div>
          </details>
          {pending.length > 1 && (
            <nav className="m-slip-pagination" aria-label="Review slips">
              <button
                className="m-text-button"
                disabled={at === 0}
                onClick={() => setIndex(at - 1)}
              >
                <ArrowLeft size={16} /> Previous
              </button>
              <button
                className="m-text-button"
                disabled={at === pending.length - 1}
                onClick={() => setIndex(at + 1)}
              >
                Next place <ArrowRight size={16} />
              </button>
            </nav>
          )}
        </article>
      ) : (
        <p className="m-review-complete">
          <Check size={16} /> All suggestions reviewed.
        </p>
      )}
      {!!reviewed.length && (
        <details className="m-resolved-issues m-help">
          <summary>
            {reviewed.length} verified or reviewed{" "}
            {reviewed.length === 1 ? "place" : "places"}
          </summary>
          {reviewed.map((i) => (
            <p className="m-reviewed-place" key={i.key}>
              <span>
                Ayah {i.event.location.ayah} · word {i.event.location.word}
              </span>
              <span>
                {i.recoveredAtMs !== undefined
                  ? "Verified on retry"
                  : i.verdict === "misheard"
                    ? "Dismissed"
                    : i.verdict === "corrected"
                      ? "Self-corrected"
                      : "Marked for practice"}
              </span>
            </p>
          ))}
        </details>
      )}
    </details>
  );
}
