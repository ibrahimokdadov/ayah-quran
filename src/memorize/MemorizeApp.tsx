import SurahPicker from "./SurahPicker";
import {surahProgress} from "./surahProgress";
import RecordButton from "../RecordButton";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Eye,
  Leaf,
  Mic,
  ShieldCheck,
  Square,
  ChevronDown,
  Volume2,
} from "lucide-react";
import {
  loadReadingData,
  validRange,
  TRANSLATION,
  type ReadingData,
} from "../listening/data";
import { passageLabel, type Passage } from "../lib/quran";
import type { Listener } from "../lib/listener";
import { listenerError } from "../lib/errors";
import {
  RecallTracker,
  refKey,
  statusOf,
  summarize,
  timing,
  captureProblem,
  skippedAyahLabel,
  type RecallSnapshot,
  type Verdict,
} from "./recall";
import { HISTORY_KEY, makeCheck, readChecks } from "./history";
import {
  addRecheck,
  hasVerifiedEnding,
  recheckPlan,
  recheckVerified,
} from "./recheck";
import ReviewPages, { reviewCounts } from "./ReviewPages";
import RecitationBook, { wordConcern } from "./RecitationBook";
import SlipReview from "./SlipReview";
import "./memorize.css";

const format = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
export default function MemorizeApp() {
  const [data, setData] = useState<ReadingData>();
  const [error, setError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [page, setPage] = useState<
    "setup" | "recite" | "review" | "practice" | "retry"
  >("setup");
  const [passage, setPassage] = useState<Passage>({
    surah: 112,
    fromAyah: 1,
    toAyah: 4,
  });
  const [initial] = useState(readChecks);
  const [checks, setChecks] = useState(initial.checks);
  const [result, setResult] = useState<RecallSnapshot>();
  const [checkId, setCheckId] = useState("");
  const [saved, setSaved] = useState(false);
  const [practiceAyah, setPracticeAyah] = useState(1);
  const [retryAyah, setRetryAyah] = useState(1);
  const [retryResult, setRetryResult] = useState<RecallSnapshot>();
  const [retryId, setRetryId] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = "Ayah — Check your memorization";
    const controller = new AbortController();
    setError("");
    loadReadingData(controller.signal)
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted)
          setError(
            "The Quran text could not load. Check your connection and try again.",
          );
      });
    return () => controller.abort();
  }, [loadAttempt]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus();
  }, [page, retryResult]);
  const reset = () => {
    setPage("setup");
    setError("");
  };
  const start = () => {
    setError("");
    setSaved(false);
    setCheckId(crypto.randomUUID());
    setPage("recite");
  };
  const done = (s: RecallSnapshot) => {
    setResult(s);
    setPage("review");
  };
  const verdict = (key: string, decision: Verdict) => {
    if (!result) return;
    setResult({
      ...result,
      issues: result.issues.map((i) =>
        i.key === key ? { ...i, verdict: decision } : i,
      ),
    });
    setSaved(false);
  };
  const save = () => {
    if (!result || initial.error) return;
    const next = [
      makeCheck(result, checkId, checks.find((c) => c.id === checkId)?.date),
      ...checks.filter((c) => c.id !== checkId),
    ];
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      setChecks(next);
      setSaved(true);
      setError("");
    } catch {
      setError(
        "This browser couldn’t save the check. Your result is still here. You can copy it before leaving.",
      );
    }
  };
  const summary = result ? summarize(result) : null;
  const rechecks = result ? recheckPlan(result) : [];
  const counts =
    result && page === "review"
      ? reviewCounts(
          result,
          new Set(rechecks.filter((r) => r.verified).map((r) => r.ayah)),
        )
      : null;
  const pendingRechecks = rechecks.filter((r) => !r.verified);
  const retry = (ayah: number) => {
    setRetryAyah(ayah);
    setRetryResult(undefined);
    setRetryId((id) => id + 1);
    setPage("retry");
  };
  const retryDone = (attempt: RecallSnapshot) => {
    setResult((previous) =>
      previous ? addRecheck(previous, attempt) : previous,
    );
    setSaved(false);
    setRetryResult(attempt);
  };
  const progressSurah = page === 'review' && result ? result.passage.surah : passage.surah;
  const progress = data && (page === 'review' || page === 'setup') ? surahProgress(data.quran, progressSurah, [...checks].reverse().filter(c => !(page === 'review' && c.id === checkId)).map(c=>c.snapshot).concat(page === 'review' && result ? [result] : [])) : null;
  const previous = checks.filter((c) => c.passage.surah === passage.surah);
  const practice = (ayah: number) => {
    setPracticeAyah(ayah);
    setPage("practice");
  };
  return (
    <div className="memorize-app" data-page={page}>
      <a className="m-skip" href="#main">
        Skip to content
      </a>
      <header className="m-header">
        <a href="/memorize" className="m-brand">
          <Leaf size={25} />
          Ayah<span>MEMORIZATION</span>
        </a>
        <details className="m-spaces">
          <summary>
            Other spaces <ChevronDown size={14} />
          </summary>
          <nav aria-label="Experiences">
            <a href="/journal">Listening journal</a>
            <a href="/revision">Revision companion</a>
          </nav>
        </details>
      </header>
      <main id="main" className="m-main">
        {error && (
          <div role="alert" className="m-alert">
            {error}
            {!data && (
              <button onClick={() => setLoadAttempt((a) => a + 1)}>
                Try again
              </button>
            )}
          </div>
        )}
        {initial.error && (
          <div role="alert" className="m-alert">
            {initial.error}
          </div>
        )}
        {!data && !error && <p role="status">Opening your Quran…</p>}
        {data && page === "setup" && (
          <>
            <div className="m-intro">
              <h1 tabIndex={-1} ref={heading}>
                Practise from memory.
              </h1>

            </div>
            <section
              className="m-card m-setup"
              aria-label="Choose your memorization check"
            >
              <SurahPicker surahs={data.quran.surahs} value={passage.surah} recent={checks.map(c=>c.passage.surah)} onPick={s=>setPassage({surah:s.number,fromAyah:1,toAyah:s.count})}/>
              {progress && progress.percent !== null && <p className="m-small">Surah memorization · {progress.percent}% verified without help</p>}
              <details className="m-range">
                <summary>Choose an ayah range</summary>
                <div className="m-fields">
                  <label>
                    From ayah
                    <input
                      type="number"
                      min={1}
                      max={data.quran.surahs[passage.surah - 1].count}
                      value={passage.fromAyah}
                      onChange={(e) =>
                        setPassage({ ...passage, fromAyah: +e.target.value })
                      }
                    />
                  </label>
                  <label>
                    To ayah
                    <input
                      type="number"
                      min={passage.fromAyah}
                      max={data.quran.surahs[passage.surah - 1].count}
                      value={passage.toAyah}
                      onChange={(e) =>
                        setPassage({ ...passage, toAyah: +e.target.value })
                      }
                    />
                  </label>
                </div>
              </details>
              {!validRange(passage) && (
                <p role="alert">Choose an ayah range within this surah.</p>
              )}
              <RecordButton label="Check my memorization" disabled={!validRange(passage)} onClick={start} />
              <p className="m-small">
                <ShieldCheck size={15} /> Private. Your audio stays on your
                device.
              </p>
            </section>
            {previous.length > 0 && (
              <section className="m-history">
                <h2>Your recent checks</h2>
                {previous.slice(0, 6).map((c) => (
                  <article key={c.id}>
                    <div>
                      <strong>{passageLabel(data.quran, c.passage)}</strong>
                      <small>
                        {new Date(c.date).toLocaleDateString()} ·{" "}
                        {c.summary.assessed}/{c.summary.total} words assessed
                        {c.interrupted ? " · interrupted" : ""}
                      </small>
                    </div>
                    <b>
                      {c.summary.percent === null
                        ? "—"
                        : `${c.summary.percent}%`}
                      <small>verified unaided recall</small>
                    </b>
                    <button
                      onClick={() => {
                        const copy = structuredClone(c.snapshot);
                        // Always take displayed Quran words from the bundled source.
                        copy.words = copy.words.map((w) => {
                          const row = data.quran.ayah(w.surah, w.ayah);
                          const range = row?.wordRanges[w.word - 1];
                          return {
                            ...w,
                            text: range
                              ? row!.text_uthmani.slice(...range)
                              : "",
                          };
                        });
                        setResult(copy);
                        setPassage(c.passage);
                        setCheckId(c.id);
                        setSaved(true);
                        setPage("review");
                      }}
                    >
                      Review check
                    </button>
                  </article>
                ))}
              </section>
            )}
            <details className="m-help">
              <summary>Before you begin</summary>
              <p>
                Words stay hidden until recognised. Help reveals one word.
                Recite naturally: recognition may take a few words to catch up.
              </p>
              <p>
                Hafs only · Recall estimates, not a tajweed assessment. First
                setup downloads a 68 MB model plus the Quran reference and
                runtime.
              </p>
            </details>
          </>
        )}
        {data && page === "recite" && (
          <Capture
            key={checkId}
            data={data}
            passage={passage}
            onDone={done}
            onBack={reset}
          />
        )}
        {data && page === "review" && result && summary && (
          <>
            <button className="m-back" onClick={reset}>
              <ArrowLeft size={16} /> Choose another passage
            </button>
            <p className="m-eyebrow">RECITATION REVIEW</p>
            <h1 className="m-review-title" tabIndex={-1} ref={heading}>
              <span>{data.quran.surahs[result.passage.surah - 1].name}</span>
              <span lang="ar" dir="rtl">
                {data.quran.surahs[result.passage.surah - 1].arabic}
              </span>
            </h1>
            <p className="m-review-range">
              Ayah{result.passage.fromAyah !== result.passage.toAyah ? "s" : ""}{" "}
              {result.passage.fromAyah}
              {result.passage.toAyah !== result.passage.fromAyah &&
                `–${result.passage.toAyah}`}
            </p>
            {result.words.length > 0 && counts && (
              <section
                className="m-card m-next-ayah"
                aria-label="Ayahs to recite again"
              >
                <ReviewPages
                  counts={counts}
                  result={result}
                  plan={rechecks}
                  retry={retry}
                />
                {rechecks.length > 0 && !pendingRechecks.length && (
                  <p>All practice ayahs verified</p>
                )}
                {rechecks.length > 1 && (
                  <details className="m-queue-details">
                    <summary>
                      Practice list · {pendingRechecks.length} remaining
                    </summary>
                    <ul className="m-retry-list">
                      {rechecks.map((r) => (
                        <li key={r.ayah} data-retry-ayah={r.ayah}>
                          <div>
                            <strong>Ayah {r.ayah}</strong>
                            <small>
                              {r.verified ? "Verified on retry" : r.reason}
                            </small>
                          </div>
                          {r.verified ? (
                            <Check size={16} />
                          ) : (
                            <button
                              className="m-text-button"
                              aria-label={`Practise ayah ${r.ayah}`}
                              onClick={() => retry(r.ayah)}
                            >
                              Practise
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </section>
            )}
            {captureProblem(result) && (
              <div className="m-alert" role="status">
                <strong>No reliable recall score yet.</strong>
                <p>{captureProblem(result)}</p>
                <button className="m-secondary" onClick={start}>
                  Retry this passage
                </button>
              </div>
            )}
            <div className="m-actions">
              <button
                className={
                  pendingRechecks.length || captureProblem(result)
                    ? "m-secondary"
                    : "m-primary"
                }
                disabled={saved || !!initial.error}
                onClick={save}
              >
                {saved ? <Check size={18} /> : <BookOpen size={18} />}{" "}
                {saved ? "Saved to your checks" : "Save this check"}
              </button>
              {!captureProblem(result) && (
                <button className="m-text-button" onClick={start}>
                  Check again
                </button>
              )}
            </div>
            <details className="m-help">
              <summary>Score details</summary>
              <div className="m-review-summary">
                <p className="m-result-note">
                  <strong>
                    {summary.verified} of {summary.total} words verified
                  </strong>
                  {summary.hint > 0 && ` · ${summary.hint} hinted`}
                </p>
                {summary.percent !== null && (
                  <p>
                    <strong className="m-score">{summary.percent}%</strong>{" "}
                    unaided recall
                  </p>
                )}
                {summary.percent === null && summary.unclear > 0 && (
                  <p>No score yet. Unclear audio doesn’t count as a mistake.</p>
                )}
                {!!result.rechecks?.length && !summary.pendingFirstAttempt && (
                  <p>
                    First recitation kept separately. Practice updates appear
                    below.
                  </p>
                )}
                {summary.pendingFirstAttempt > 0 && (
                  <p>
                    {summary.pendingFirstAttempt}{" "}
                    {summary.pendingFirstAttempt === 1
                      ? "word was"
                      : "words were"}{" "}
                    verified on retry. First recitation kept separately.
                  </p>
                )}
                {summary.percent !== null && summary.unassessed > 0 && (
                  <p>Some words not yet assessed.</p>
                )}
              </div>

              <p>
                Verified words without a reported slip or hint are divided by
                every word in your selection, including uncertain and unheard
                words. Repeating a word does not erase a hint or reviewed slip.
                A position match alone never counts as correct. A score is
                withheld while recognition is uncertain. Unclear audio remains
                unverified. A later verified attempt resolves the warning and
                counts as corrected or retried, while preserving the earlier
                attempt.
              </p>
            </details>
            {result.interrupted && (
              <p role="status" className="m-alert">
                This check was interrupted or the page went into the background.
                Some audio may be missing.
              </p>
            )}
            {result.issues.length > 0 && (
              <SlipReview result={result} onVerdict={verdict} onRetry={retry} />
            )}
            <details className="m-section m-review-detail m-meaning-detail">
              <summary>
                Practise with meaning <BookOpen size={16} />
              </summary>
              <div className="m-ayah-list">
                {Array.from(
                  {
                    length: result.passage.toAyah - result.passage.fromAyah + 1,
                  },
                  (_, i) => i + result.passage.fromAyah,
                ).map((a) => {
                  const words = result.words.filter((w) => w.ayah === a);
                  const good = words.filter(
                    (w) => w.verification === "supported",
                  ).length;
                  const care = words.some((w) =>
                    ["hint", "mistake", "corrected", "unclear"].includes(
                      statusOf(w, result.issues),
                    ),
                  );
                  return (
                    <button onClick={() => practice(a)} key={a}>
                      <span>
                        Ayah {a}
                        <small>
                          {good}/{words.length} words verified
                        </small>
                      </span>
                      <span>
                        {care
                          ? "Practise with meaning"
                          : good === words.length
                            ? "Review meaning"
                            : "Check again"}{" "}
                        <ArrowRight size={15} />
                      </span>
                    </button>
                  );
                })}
              </div>
            </details>
            <details className="m-diagnostics">
              <summary>Listener timing · experimental</summary>
              {result.diagnostics && (
                <p>
                  Microphone:{" "}
                  {result.diagnostics.audibleSamples
                    ? "sound received"
                    : result.diagnostics.audioSamples
                      ? "quiet"
                      : "no audio received"}
                  . Recognition updates: {result.diagnostics.positions} ·
                  Locked: {result.diagnostics.locked} · Accepted:{" "}
                  {result.diagnostics.accepted} · Outside selection:{" "}
                  {result.diagnostics.outside} · Held: {result.diagnostics.held}
                  .
                </p>
              )}
              <p>
                First reliable position:{" "}
                {result.firstMatchMs === undefined
                  ? "not detected"
                  : format(result.firstMatchMs)}{" "}
                after capture began.
              </p>
              <p>
                Audio-clock-to-event lag: median {timing(result).median ?? "—"}{" "}
                ms · 95th percentile {timing(result).p95 ?? "—"} ms ·{" "}
                {result.lagSamples.length} samples.
              </p>
              <p>
                This includes buffering and processing. It is not measured
                word-end-to-reveal latency and does not establish phone
                performance. Model: Tilawa V2 Full. A word can appear later
                while the tracker gathers evidence.
              </p>
              {import.meta.env.DEV && (
                <details>
                  <summary>Word verification details</summary>
                  <pre
                    data-verification-details
                    style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                  >
                    {JSON.stringify(
                      {
                        passage: result.passage,
                        words: result.words,
                        issues: result.issues,
                        rechecks: result.rechecks,
                      },
                      null,
                      2,
                    )}
                  </pre>
                </details>
              )}
            </details>
            {progress && <section className="unaided-total"><strong>{progress.percent === null ? '—' : progress.percent+'%'}</strong><div>Surah memorization<small>{progress.percent === null ? 'No verified estimate yet.' : `${progress.verified} of ${progress.total} words verified without help across your checks.`}</small></div></section>}
          </>
        )}
        {data &&
          page === "retry" &&
          result &&
          (retryResult ? (
            <>
              <h1 tabIndex={-1} ref={heading}>
                {recheckVerified(result, retryResult)
                  ? `Ayah ${retryAyah} verified.`
                  : `Let’s try ayah ${retryAyah} again.`}
              </h1>
              <p className="m-lead" role="status">
                {recheckVerified(result, retryResult)
                  ? pendingRechecks.length
                    ? `${pendingRechecks.length} ayah${pendingRechecks.length === 1 ? "" : "s"} left to check.`
                    : "All your retry ayahs are now verified."
                  : retryResult.words.some((w) => w.hinted)
                    ? "You used a hint. Try the whole ayah once more from memory."
                    : "The listener couldn’t verify the whole ayah. This is still an open check, not a confirmed mistake."}
              </p>
              {!recheckVerified(result, retryResult) && (
                <p>
                  {
                    retryResult.words.filter(
                      (w) => w.verification === "supported",
                    ).length
                  }{" "}
                  of {retryResult.words.length} words verified.
                </p>
              )}
              <div className="m-actions">
                {!recheckVerified(result, retryResult) ? (
                  <button
                    className="m-primary"
                    onClick={() => retry(retryAyah)}
                  >
                    <Mic size={18} /> Try this ayah again
                  </button>
                ) : pendingRechecks.length > 0 ? (
                  <button
                    className="m-primary"
                    onClick={() => retry(pendingRechecks[0].ayah)}
                  >
                    Next: ayah {pendingRechecks[0].ayah}{" "}
                    <ArrowRight size={17} />
                  </button>
                ) : null}
                <button
                  className="m-secondary"
                  onClick={() => setPage("review")}
                >
                  Back to my check
                </button>
              </div>
            </>
          ) : (
            <Capture
              key={`retry:${retryId}`}
              data={data}
              passage={{
                surah: result.passage.surah,
                fromAyah: retryAyah,
                toAyah: retryAyah,
              }}
              prompt={`Recite ayah ${retryAyah} again from memory.`}
              autoStart
              onDone={retryDone}
              onBack={() => setPage("review")}
            />
          ))}
        {data && page === "practice" && (
          <>
            <button
              className="m-back"
              onClick={() => setPage(result ? "review" : "setup")}
            >
              <ArrowLeft size={16} />{" "}
              {result ? "Back to my check" : "Back to start"}
            </button>
            <h1 tabIndex={-1} ref={heading}>
              Read. Hide. Recall.
            </h1>
            <p className="m-lead">
              Read the ayah and its meaning. Then hide it and recite again,
              starting with the preceding ayah to practise the connection.
            </p>
            {Array.from(
              { length: practiceAyah > 1 ? 2 : 1 },
              (_, i) => Math.max(1, practiceAyah - 1) + i,
            ).map((a) => (
              <article className="m-card m-study" key={a}>
                <p className="m-eyebrow">
                  {data.quran.surahs[passage.surah - 1].name} · {passage.surah}:
                  {a}
                  {a < practiceAyah ? " · THE CONNECTION" : ""}
                </p>
                <p lang="ar" dir="rtl" className="m-arabic">
                  {data.quran.ayah(passage.surah, a)?.text_uthmani}
                </p>
                <p className="m-translation">
                  {data.translations.get(`${passage.surah}:${a}`)}
                </p>
                <small>English · {TRANSLATION.name}</small>
                <a
                  href={`https://quran.com/en/${passage.surah}:${a}/tafsirs/en-tafisr-ibn-kathir`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Read Ibn Kathir’s tafsir ↗
                </a>
              </article>
            ))}
            <button
              className="m-primary"
              onClick={() => {
                setPassage({
                  surah: passage.surah,
                  fromAyah: Math.max(1, practiceAyah - 1),
                  toAyah: practiceAyah,
                });
                start();
              }}
            >
              <Eye size={18} /> Hide and check these ayahs
            </button>
            <p className="m-note">
              Come back for another unassisted check tomorrow. Immediate
              repetition and delayed recall tell you different things.
            </p>
          </>
        )}
      </main>
      <footer className="m-footer">
        <Leaf size={15} />
        <span>Private, on-device practice</span>
        <a href="https://tilawa.dev" target="_blank" rel="noreferrer">
          Powered by Tilawa V2
        </a>
        <a href="/TILAWA-NOTICE.md">Credits</a>
      </footer>
    </div>
  );
}

function Capture({
  data,
  passage,
  onDone,
  onBack,
  prompt,
  autoStart = true,
}: {
  data: ReadingData;
  passage: Passage;
  onDone: (s: RecallSnapshot) => void;
  onBack: () => void;
  prompt?: string;
  autoStart?: boolean;
}) {
  const [module, setModule] = useState<typeof import("../lib/listener")>();
  const [initialTracker] = useState(
    () => new RecallTracker(data.quran, passage),
  );
  const tracker = useRef(initialTracker);
  const [snapshot, setSnapshot] = useState(tracker.current.copy());
  const [phase, setPhase] = useState<
    "ready" | "loading" | "listening" | "finishing"
  >(autoStart ? "loading" : "ready");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("Preparing the listener…");
  const [fraction, setFraction] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [ayah, setAyah] = useState(passage.fromAyah);
  const [level, setLevel] = useState(0);
  const followAyah = useRef(true);
  const active = useRef<Listener | null>(null);
  const mounted = useRef(false);
  const began = useRef(0);
  const lastLevel = useRef(0);
  const lastVoice = useRef(0);
  const ending = useRef(false);
  const endingSince = useRef(0);
  const finishing = useRef(false);
  const startedAutomatically = useRef(false);
  const focus = useRef<HTMLHeadingElement>(null);
  const revealed = useRef(new Set<string>());
  const concerns = useRef(
    new Map<string, "omitted" | "uncertain" | "mismatch">(),
  );
  const publishSnapshot = (next: RecallSnapshot) => {
    for (const word of next.words) {
      if (
        word.revealed &&
        (!word.hinted || word.pageHint) &&
        !concerns.current.has(refKey(word)) &&
        !wordConcern(word, next)
      )
        revealed.current.add(refKey(word));
    }
    setSnapshot(next);
  };

  useEffect(() => {
    mounted.current = true;
    focus.current?.focus();
    import("../lib/listener")
      .then((m) => {
        if (mounted.current) setModule(m);
      })
      .catch(() => {
        if (mounted.current) { setError("The listener could not load. Reload this page to retry."); setPhase("ready"); }
      });
    return () => {
      mounted.current = false;
      const client = active.current;
      active.current = null;
      void client?.dispose().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (phase !== "listening") return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    const hidden = () => {
      if (document.hidden) {
        tracker.current.snapshot.interrupted = true;
        publishSnapshot(tracker.current.copy());
      }
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== "loading" && phase !== "listening" && phase !== "finishing")
      return;
    const guard = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [phase]);

  const start = async () => {
    if (!module) return;
    const client = new module.Listener({ tier: "full", verifyRecall: true });
    active.current = client;
    tracker.current = new RecallTracker(data.quran, passage);
    revealed.current.clear();
    concerns.current.clear();
    publishSnapshot(tracker.current.copy());
    setSeconds(0);
    setLevel(0);
    followAyah.current = true;
    began.current = 0;
    ending.current = false;
    endingSince.current = 0;
    finishing.current = false;
    lastVoice.current = performance.now();
    setError("");
    setPhase("loading");
    setMessage("Preparing the microphone…");
    setFraction(0);
    setAyah(passage.fromAyah);
    try {
      await client.start(
        passage,
        (p) => {
          if (active.current !== client || !mounted.current) return;
          setMessage(
            p.stage === "warmup"
              ? "Getting ready…"
              : `${p.fromCache ? "Loading" : "Downloading"} ${p.stage === "model" ? "the listening model" : "the Quran reference"}…`,
          );
          setFraction(p.fraction);
        },
        (e) => {
          if (active.current !== client || !mounted.current) return;
          tracker.current.accept(
            e,
            began.current ? performance.now() - began.current : 0,
            e.type === "position" ? client.eventLag(e.timeMs) : undefined,
          );
          const next = tracker.current.copy();
          publishSnapshot(next);
          if (followAyah.current && next.cursor >= 0)
            setAyah(next.words[next.cursor].ayah);
        },
        (db) => {
          if (active.current === client && Number.isFinite(db) && db > -50)
            lastVoice.current = performance.now();
          if (active.current === client && mounted.current)
            tracker.current.audio(db);
          if (
            active.current === client &&
            mounted.current &&
            Date.now() - lastLevel.current > 80
          ) {
            lastLevel.current = Date.now();
            setLevel(
              Number.isFinite(db)
                ? Math.max(0, Math.min(1, (db + 55) / 35))
                : 0,
            );
          }
        },
        (e) => {
          if (active.current !== client || !mounted.current) return;
          setError(listenerError(e));
          tracker.current.snapshot.diagnostics!.error = listenerError(e);
          tracker.current.snapshot.interrupted = true;
          active.current = null;
          void client.dispose().catch(() => {});
          onDone(tracker.current.copy());
        },
        (audit, final = true) => {
          if (active.current !== client || !mounted.current) return;
          if (final) tracker.current.applyAudit(audit);
          else tracker.current.previewAudit(audit);
          for (const word of audit.words) {
            const settled =
              final ||
              (word.endMs !== undefined &&
                word.endMs <= (audit.settledThroughMs ?? -1));
            if (!settled) continue;
            if (word.status === "supported")
              concerns.current.delete(refKey(word));
            else if (word.status === "omitted")
              concerns.current.set(refKey(word), "omitted");
            else if (word.status === "uncertain")
              concerns.current.set(refKey(word), "uncertain");
          }
          const next = tracker.current.copy();
          const atEnd = hasVerifiedEnding(next, audit);
          if (atEnd && !ending.current) endingSince.current = performance.now();
          ending.current = atEnd;
          publishSnapshot(next);
          if (followAyah.current && next.cursor >= 0)
            setAyah(next.words[next.cursor].ayah);
        },
      );
      if (active.current === client && mounted.current) {
        began.current = performance.now();
        setPhase("listening");
      }
    } catch (e) {
      if (active.current === client && mounted.current) {
        active.current = null;
        setError(listenerError(e));
        setPhase("ready");
      }
    }
  };

  const cancel = () => {
    const client = active.current;
    active.current = null;
    void client?.dispose().catch(() => {});
    onBack();
  };

  const finish = async () => {
    if (finishing.current || !active.current) return;
    finishing.current = true;
    const client = active.current;
    setPhase("finishing");
    try {
      await client?.stop();
    } catch (e) {
      tracker.current.snapshot.interrupted = true;
      tracker.current.snapshot.diagnostics!.error = listenerError(e);
    }
    if (active.current === client && mounted.current) {
      active.current = null;
      onDone(tracker.current.copy());
    }
    await client?.dispose().catch(() => {});
  };

  useEffect(() => {
    if (module && autoStart && !startedAutomatically.current) {
      startedAutomatically.current = true;
      void start();
    }
  }, [module, autoStart]);

  useEffect(() => {
    if (phase !== "listening") return;
    const timer = setInterval(() => {
      const s = tracker.current.snapshot;
      if (
        ending.current &&
        s.cursor === s.words.length - 1 &&
        !["wrong-passage", "checking-passage"].includes(s.tracking) &&
        performance.now() - lastVoice.current >= 1800 &&
        performance.now() - endingSince.current >= 1200
      )
        void finish();
    }, 250);
    return () => clearInterval(timer);
  }, [phase]);

  const hint = (location?: { surah: number; ayah: number; word: number }) => {
    const word = tracker.current.hint(location);
    if (word) setAyah(word.ayah);
    publishSnapshot(tracker.current.copy());
  };

  const skipNotice = [...snapshot.issues]
    .reverse()
    .find(
      (i) =>
        i.skippedAyahs?.length &&
        i.recoveredAtMs === undefined &&
        i.verdict === undefined,
    );

  const live = phase === "listening" || phase === "finishing";
  const statusText =
    phase === "finishing"
      ? "Finishing…"
      : phase === "listening"
        ? level > 0
          ? "Listening"
          : "Waiting for your voice"
        : phase === "loading"
          ? "Getting ready…"
          : "Ready when you are";
  const statusClass =
    phase === "listening" ? (level > 0 ? "listening" : "waiting") : phase;
  const navigation = snapshot.navigation;
  const feedback =
    snapshot.tracking === "wrong-passage"
      ? "Different passage detected. Return to your selected ayahs."
      : snapshot.tracking === "checking-passage"
        ? "Checking your place…"
        : snapshot.liveFeedback
          ? `${snapshot.liveFeedback.kind === "omitted" ? "Possible missing word" : "Couldn't verify"} · ayah ${snapshot.liveFeedback.location.ayah}, word ${snapshot.liveFeedback.location.word}`
          : snapshot.lastRecovery &&
              seconds * 1000 - snapshot.lastRecovery.timeMs <= 6000
            ? `Verified on retry · ayah ${snapshot.lastRecovery.location.ayah}, word ${snapshot.lastRecovery.location.word}`
            : navigation?.kind === "repeat" &&
                seconds * 1000 - navigation.timeMs <= 6000
              ? `Repeating ayah ${navigation.detected.ayah} · following you`
              : seconds * 1000 - (snapshot.lastVerifiedMs ?? 0) > 5000 &&
                  snapshot.diagnostics!.audibleSamples > 20
                ? `No words verified recently. Try ayah ${ayah} again.`
                : snapshot.cursor >= 0 && snapshot.words.some((w) => w.revealed)
                  ? `Following ayah ${snapshot.words[snapshot.cursor].ayah}`
                  : "Recite a few words to find your place";
  const needsAttention =
    snapshot.tracking === "wrong-passage" || !!snapshot.liveFeedback;
  const basmalahRow = data.quran.ayah(1, 1);

  return (
    <section className="m-recite-screen" aria-label="Recitation">
      <div className="m-capture-toolbar">
        <button className="m-back" onClick={cancel}>
          <ArrowLeft size={16} /> {phase === "ready" ? "Back" : "Cancel check"}
        </button>
        {live && (
          <span className="m-timer" aria-label="Recording duration">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </span>
        )}
      </div>
      <div className="m-capture-heading">
        <p className="m-eyebrow">FROM MEMORY</p>
        <h1 ref={focus} tabIndex={-1}>
          {data.quran.surahs[passage.surah - 1].name}
        </h1>
        <p className="m-ayah-indicator">
          {live
            ? `Ayah ${ayah} of ${passage.toAyah}`
            : passage.fromAyah === passage.toAyah
              ? `Ayah ${passage.fromAyah}`
              : `Ayahs ${passage.fromAyah}–${passage.toAyah}`}
        </p>
      </div>
      {error && (
        <p className="m-alert" role="alert">
          {error}
        </p>
      )}
      {live && <div className={`m-voice ${statusClass}`}>
        <div className="m-wave" aria-hidden="true">
          {Array.from({ length: 31 }, (_, i) => {
            const envelope =
              16 + 64 * Math.pow(Math.sin((i / 30) * Math.PI), 1.5);
            return (
              <span
                key={i}
                className="m-wave-bar"
                style={{
                  height: 5 + (phase === "listening" ? level : 0) * envelope,
                  animationDelay: `${i * -0.09}s`,
                }}
              />
            );
          })}
        </div>
        <div className="m-status" role="status">
          <span className={`m-status-dot ${statusClass}`} aria-hidden="true" />
          {statusText}
        </div>
      </div>}
      {prompt && <p className="m-retry-prompt">{prompt}</p>}
      {phase === "ready" && (
        <div className="m-ready">
          <p className="m-lead">Words appear as you recite. Take your time.</p>
          <RecordButton onClick={start} disabled={!module} label={module ? "Start listening" : "Preparing…"} />
          <p className="m-small">
            Your check opens automatically when you finish.
          </p>
        </div>
      )}
      {phase === "loading" && (
        <div className="m-loading" role="status">
          <span className="m-start-spinner" aria-hidden="true" />
          <p>{message}</p>
          <progress
            aria-label="Listener setup progress"
            value={fraction}
            max={1}
          />
          <p className="m-small">Allow microphone access if prompted. Listening starts automatically.</p>
        </div>
      )}
      {live && (
        <>
          <div className="m-reading-area">
            {!!snapshot.basmalah?.heardWords.length && basmalahRow && (
              <div className="m-basmalah" aria-label="Recognised basmalah">
                <span lang="ar" dir="rtl">
                  {basmalahRow.wordRanges.map(([from, to], index) =>
                    snapshot.basmalah!.heardWords.includes(index + 1) ? (
                      <span data-basmalah-word={index + 1} key={index}>
                        {basmalahRow.text_uthmani.slice(from, to)}{" "}
                      </span>
                    ) : null,
                  )}
                </span>
                <small>
                  {snapshot.basmalah?.complete
                    ? "Basmalah recognised"
                    : "Hearing basmalah…"}
                </small>
              </div>
            )}
            <RecitationBook
              snapshot={snapshot}
              ayah={ayah}
              revealed={revealed.current}
              concerns={concerns.current}
              onReveal={(words) => {
                tracker.current.showPage(words, revealed.current);
                publishSnapshot(tracker.current.copy());
              }}
            />
          </div>
          <div className="m-feedback">
            {snapshot.interrupted && (
              <p className="m-alert" role="status">
                The page went into the background. This check may be incomplete.
              </p>
            )}
            {skipNotice && (
              <p className="m-alert" role="status" data-skip-notice>
                {skippedAyahLabel(skipNotice.skippedAyahs!)}. Following ayah{" "}
                {snapshot.words[Math.max(0, snapshot.cursor)].ayah}. Saved for
                review.
              </p>
            )}
            <p
              className={`m-comment${needsAttention ? " m-comment-attention" : ""}`}
              role={needsAttention ? "alert" : "status"}
            >
              {needsAttention && <Volume2 size={16} aria-hidden="true" />}
              {feedback}
            </p>
            {snapshot.liveFeedback && (
              <button
                className="m-text-button"
                disabled={phase !== "listening"}
                onClick={() => hint(snapshot.liveFeedback!.location)}
              >
                <Eye size={16} /> Show this word
              </button>
            )}
          </div>
          <div className="m-recite-actions">
            <button
              className="m-secondary"
              onClick={() => hint()}
              disabled={
                phase !== "listening" ||
                snapshot.cursor >= snapshot.words.length - 1
              }
            >
              <Eye size={17} /> Help me
            </button>
            <button
              className="m-primary"
              onClick={finish}
              disabled={phase !== "listening"}
            >
              <Square size={15} /> Finish & review
            </button>
          </div>
          <details className="m-help m-capture-help">
            <summary>How it works</summary>
            <p>
              Words stay blank until recognised. Red marks a possible missed or
              unclear word; repeat it to check again. Help reveals a word in
              amber. This listener does not assess tashkeel or tajweed.
            </p>
          </details>
        </>
      )}
    </section>
  );
}
