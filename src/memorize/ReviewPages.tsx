import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Mic } from "lucide-react";
import { refKey, type RecallSnapshot, type RecallWord } from "./recall";
import type { recheckPlan } from "./recheck";

const labels = {
  missed: "Possibly missed",
  mismatch: "Possible wrong word",
  ending: "Ending not verified",
  sound: "Check pronunciation",
  unclear: "Not clearly heard",
} as const;
function mark(word: RecallWord, result: RecallSnapshot) {
  const relevant = result.issues.filter(
    (i) =>
      refKey(i.event.location) === refKey(word) ||
      i.skippedAyahs?.includes(word.ayah),
  );
  const open = relevant.filter(
    (i) =>
      i.recoveredAtMs === undefined &&
      i.event.state !== "resolved" &&
      i.verdict !== "corrected" &&
      i.verdict !== "misheard",
  );
  if (
    open.some(
      (i) =>
        i.skippedAyahs?.includes(word.ayah) ||
        i.event.errorClass === "omitted_word",
    )
  )
    return "missed";
  if (
    open.some(
      (i) =>
        ![
          "omitted_word",
          "wrong_word",
          "added_word",
          "skipped_passage",
        ].includes(i.event.errorClass),
    )
  )
    return "sound";
  if ((open.length || !relevant.length) && (open.some(i=>i.event.errorClass==='wrong_word' && (i.event.state==='confirmed' || i.verdict==='mistake')) || (word.verification==='uncertain' && word.auditReason==='phonetic-mismatch' && (word.auditConfidence ?? 0)>=0.8))) return 'mismatch';
  if (open.some((i) => i.source !== "sequence")) return "unclear";
  if (!relevant.length)
    return word.verification === "omitted"
      ? "missed"
      : word.verification === "uncertain"
        ? "unclear"
        : undefined;
}

export function reviewCounts(
  result: RecallSnapshot,
  verifiedAyahs: Set<number>,
) {
  const mistakes: RecallWord[] = [];
  const marks = new Map<string, keyof typeof labels>();
  const byAyah = new Map<number, RecallWord[]>();
  for (const word of result.words) {
    if (verifiedAyahs.has(word.ayah)) continue;
    const kind = mark(word, result);
    if (kind) marks.set(refKey(word), kind);
    if (!byAyah.has(word.ayah)) byAyah.set(word.ayah, []);
    byAyah.get(word.ayah)!.push(word);
  }
  const anchored = (w:RecallWord) => w.verification === 'supported';
  const first = result.words.findIndex(anchored);
  const last = result.words.reduce((n,w,i)=>anchored(w)?i:n,-1);
  const unlocated = (w:RecallWord) => (!w.verification || w.verification==='unassessed') && !w.seen && !w.hinted && !result.issues.some(i=>refKey(i.event.location)===refKey(w) && (i.verdict==='misheard'||i.verdict==='corrected'||i.recoveredAtMs!==undefined));
  // An empty ayah between independently heard words is a possible gap. Silence at the end is not a skip.
  const boundedAyahs = new Set(result.words.slice(first+1,last).map(w=>w.ayah));
  for(const [ayah,words] of byAyah) {
    if(first>=0 && boundedAyahs.has(ayah) && words.every(w=>unlocated(w) && !marks.has(refKey(w))))
      for(const w of words) marks.set(refKey(w),'missed');
  }
  const endVerified = last===result.words.length-1 && last>=0;
  const incomplete = !endVerified;
  const tail = last>=0 ? result.words.slice(last+1).find(w=>!verifiedAyahs.has(w.ayah)) : undefined;
  if(last>=0) for(const w of result.words.slice(last+1)) if(!verifiedAyahs.has(w.ayah) && !marks.has(refKey(w)) && unlocated(w)) marks.set(refKey(w),'ending');
  const skippedAyahs = new Set(
    [...byAyah]
      .filter(([, words]) =>
        words.every((w) => marks.get(refKey(w)) === "missed"),
      )
      .map(([ayah]) => ayah),
  );
  let missed = 0,
    misread = 0,
    unclear = 0,
    unchecked = 0;
  const confirmed = new Set(
    result.issues
      .filter(
        (i) =>
          i.source !== "sequence" &&
          i.recoveredAtMs === undefined &&
          i.event.state !== "resolved" &&
          i.verdict !== "corrected" &&
          i.verdict !== "misheard" &&
          (i.verdict === "mistake" || i.event.state === "confirmed"),
      )
      .map((i) => refKey(i.event.location)),
  );
  for (const word of result.words) {
    if (verifiedAyahs.has(word.ayah)) continue;
    if (skippedAyahs.has(word.ayah)) {
      if (word.word === 1) mistakes.push(word);
      continue;
    }
    const kind = marks.get(refKey(word));
    if (kind === "missed") {
      missed++;
      mistakes.push(word);
    } else if (confirmed.has(refKey(word)) || kind === "sound" || kind === "mismatch") {
      misread++;
      mistakes.push(word);
    } else if (kind === "unclear") unclear++;
    else if (word.verification !== "supported") unchecked++;
  }
  const reason = (n: number, one: string, many: string) =>
    n ? `${n} ${n === 1 ? one : many}` : "";
  const reasons = [
    skippedAyahs.size
      ? `Possibly skipped: ${skippedAyahs.size === 1 ? "ayah" : "ayahs"} ${[...skippedAyahs].join(", ")}`
      : "",
    reason(missed, "word possibly skipped", "words possibly skipped"),
    reason(misread, "word to correct", "words to correct"),
    reason(unclear, "word not clearly heard", "words not clearly heard"),
    reason(unchecked, "word not checked", "words not checked"),
  ].filter(Boolean);
  return {
    incomplete, tail, lastHeard:result.words[last], marks,
    mistakes,
    skippedAyahs: [...skippedAyahs].sort((a, b) => a - b),
    reasons,
  };
}

export default function ReviewPages({
  result,
  plan,
  retry,
  counts,
}: {
  counts: ReturnType<typeof reviewCounts>;
  result: RecallSnapshot;
  plan: ReturnType<typeof recheckPlan>;
  retry: (ayah: number) => void;
}) {
  const pages: RecallWord[][][] = [];
  let count = 0;
  const verses = new Map<number, RecallWord[]>();
  for (const w of result.words) {
    if (!verses.has(w.ayah)) verses.set(w.ayah, []);
    verses.get(w.ayah)!.push(w);
  }
  for (const words of verses.values()) {
    if (
      !pages.length ||
      pages.at(-1)!.length >= 4 ||
      count + words.length > 85
    ) {
      pages.push([]);
      count = 0;
    }
    pages.at(-1)!.push(words);
    count += words.length;
  }
  const pending = plan.filter((r) => !r.verified);
  const [selected, setSelected] = useState<number>();
  const [target, setTarget] = useState<{
    ayah: number;
    word?: number;
    group: string;
    at: number;
  }>();
  const focus = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (target) focus.current?.focus();
  }, [target]);
  const groups = [
    {
      name: "Possible mistakes",
      items: counts.mistakes.map((w) => ({
        ayah: w.ayah,
        word: counts.skippedAyahs.includes(w.ayah) ? undefined : w.word,
      })),
    },
    {
      name: "Possibly skipped ayahs",
      items: counts.skippedAyahs.map((ayah) => ({ ayah })),
    },
    {
      name: pending.length === 1 ? "ayah to review" : "ayahs to review",
      items: pending.map((r) => ({ ayah: r.ayah })),
    },
  ];
  function jump(g: (typeof groups)[number], at: number) {
    const item = g.items[at];
    if (!item) return;
    setSelected(pages.findIndex((p) => p.some((v) => v[0].ayah === item.ayah)));
    setTarget({ ...item, group: g.name, at });
  }
  if (!pages.length) return null;
  const index =
    selected ??
    Math.max(
      0,
      pages.findIndex((p) => p.some((v) => v[0].ayah === pending[0]?.ayah)),
    );
  const page = pages[index];
  const next =
    pending.find((r) => r.ayah === target?.ayah) ??
    pending.find((r) => page.some((v) => v[0].ayah === r.ayah));
  const used = new Set<string>();
  const content = page.map((words) => (
    <span className="review-verse" key={words[0].ayah}>
      {words.map((w) => {
        const kind = counts.marks.get(refKey(w));
        if (kind) used.add(kind);
        return (
          <span
            key={refKey(w)}
            ref={
              target?.ayah === w.ayah && (target.word ?? 1) === w.word
                ? focus
                : undefined
            }
            tabIndex={
              target?.ayah === w.ayah && (target.word ?? 1) === w.word
                ? -1
                : undefined
            }
          >
            {kind ? (
              <mark data-review-mark={kind} title={labels[kind]}>
                <span className="review-spoken-label" lang="en">
                  {labels[kind]}:{" "}
                </span>
                {w.text}
              </mark>
            ) : (
              w.text
            )}{" "}
          </span>
        );
      })}
      <span className="m-ayah-seal">
        {words[0].ayah.toLocaleString("ar-EG")}
      </span>{" "}
    </span>
  ));
  return (
    <>
      {counts.incomplete && <section className="review-ending"><strong>{counts.lastHeard ? 'Recitation incomplete' : 'No clear recitation to assess'}</strong><p>{counts.lastHeard ? `The last word verified was in ayah ${counts.lastHeard.ayah}, word ${counts.lastHeard.word}. The ending of this selection wasn’t verified.` : 'The listener couldn’t verify where you reached.'}</p>{counts.tail && <button className="m-text-button" onClick={()=>jump({name:'Continue from here',items:[counts.tail!]},0)}>Show ayah {counts.tail.ayah}, word {counts.tail.word}</button>}</section>}
      <nav className="m-review-links" aria-label="Find places to review">
        {groups.filter(g=>g.items.length).map((g) => (
          <button
            key={g.name}
            disabled={!g.items.length}
            onClick={() => jump(g, 0)}
          >
            <strong>{g.items.length}</strong>
            {g.name}
          </button>
        ))}
      </nav>
      {!!counts.reasons.length && (
        <p className="m-recall-breakdown">{counts.reasons.join(" · ")}</p>
      )}
      <div className="review-reader">
        <header className="review-reader-head">
          <span>
            Ayahs {page[0][0].ayah}
            {page.length > 1 && `–${page.at(-1)![0].ayah}`}
          </span>
          {pages.length > 1 && (
            <nav aria-label="Review pages">
              <button
                aria-label="Previous review page"
                disabled={!index}
                onClick={() => {
                  setTarget(undefined);
                  setSelected(index - 1);
                }}
              >
                <ChevronLeft size={18} />
              </button>
              <span aria-live="polite">
                {index + 1} / {pages.length}
              </span>
              <button
                aria-label="Next review page"
                disabled={index === pages.length - 1}
                onClick={() => {
                  setTarget(undefined);
                  setSelected(index + 1);
                }}
              >
                <ChevronRight size={18} />
              </button>
            </nav>
          )}
        </header>
        {target && (
          <div className="review-target">
            <span aria-live="polite">
              {target.group} · Ayah {target.ayah}
              {target.word ? ", word " + target.word : ""}
            </span>
            {groups
              .filter((g) => g.name === target.group && g.items.length > 1)
              .map((g) => (
                <button
                  key={g.name}
                  className="m-text-button"
                  onClick={() => jump(g, (target.at + 1) % g.items.length)}
                >
                  Next ({target.at + 1}/{g.items.length})
                </button>
              ))}
          </div>
        )}
        <div className="review-script" key={index} dir="rtl" lang="ar">
          {content}
        </div>
        {!!used.size && (
          <div className="review-key">
            {(Object.keys(labels) as (keyof typeof labels)[])
              .filter((k) => used.has(k))
              .map((k) => (
                <span key={k}>
                  <i data-review-mark={k} />
                  {labels[k]}
                </span>
              ))}
          </div>
        )}
        {next && (
          <div className="review-practice">
            <button className="m-primary" onClick={() => retry(next.ayah)}>
              <Mic size={17} /> Recite ayah {next.ayah}
            </button>
            <small>
              {counts.skippedAyahs.includes(next.ayah)
                ? "Possibly skipped ayah"
                : next.reason}
            </small>
          </div>
        )}
      </div>
    </>
  );
}
