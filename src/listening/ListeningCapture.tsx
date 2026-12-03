import RecordButton from "../RecordButton";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  LoaderCircle,
  Mic,
  ShieldCheck,
  Square,
  Volume2,
} from "lucide-react";
import type { Listener } from "../lib/listener";
import type { Passage, Quran } from "../lib/quran";
import { passageLabel } from "../lib/quran";
import { PassageMatches } from "./matches";
import { listenerError } from "../lib/errors";

export default function ListeningCapture({
  quran,
  onRead,
  onChoose,
  onBack,
}: {
  quran: Quran;
  onRead: (passages: Passage[]) => void;
  onChoose: () => void;
  onBack: () => void;
}) {
  const [module, setModule] = useState<typeof import("../lib/listener")>();
  const [phase, setPhase] = useState<
    "ready" | "loading" | "listening" | "finishing" | "matches" | "empty"
  >("ready");
  const [message, setMessage] = useState("Preparing the listener…");
  const [fraction, setFraction] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [ranges, setRanges] = useState<Passage[]>([]);
  const [selected, setSelected] = useState<boolean[]>([]);
  const [interrupted, setInterrupted] = useState(false);
  const [level, setLevel] = useState(0);
  const active = useRef<Listener | null>(null);
  const mounted = useRef(false);
  const tracker = useRef(
    new PassageMatches((s, a) => quran.ayah(s, a)?.wordRanges.length ?? 0),
  );
  const lastLevel = useRef(0);
  useEffect(() => {
    mounted.current = true;
    import("../lib/listener")
      .then((m) => {
        if (mounted.current) setModule(m);
      })
      .catch(() => {
        if (mounted.current)
          setError(
            "The listener could not load. Reload this page to retry, or choose a passage below.",
          );
      });
    return () => {
      mounted.current = false;
      const current = active.current;
      active.current = null;
      void current?.dispose().catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (phase !== "listening") return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    const visibility = () => {
      if (document.hidden) setInterrupted(true);
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [phase]);
  const start = async () => {
    if (!module) return;
    const client = new module.Listener();
    active.current = client;
    tracker.current = new PassageMatches(
      (s, a) => quran.ayah(s, a)?.wordRanges.length ?? 0,
    );
    setRanges([]);
    setSeconds(0);
    setError("");
    setInterrupted(false);
    setFraction(0);
    setPhase("loading");
    try {
      await client.start(
        null,
        (p) => {
          if (active.current === client && mounted.current) {
            setMessage(
              p.stage === "warmup"
                ? "Getting the listener ready…"
                : `${p.fromCache ? "Loading" : "Downloading"} ${p.stage === "model" ? "the listening model" : "the Quran reference"}…`,
            );
            setFraction(p.fraction);
          }
        },
        (e) => {
          if (active.current === client && mounted.current) {
            const next = tracker.current.accept(e);
            setRanges(next);
          }
        },
        (db) => {
          if (
            active.current === client &&
            mounted.current &&
            Date.now() - lastLevel.current > 100
          ) {
            lastLevel.current = Date.now();
            setLevel(Math.max(0, Math.min(1, (db + 60) / 60)));
          }
        },
        (e) => {
          if (active.current === client && mounted.current) {
            setError(listenerError(e));
            active.current = null;
            setPhase("ready");
            void client.dispose().catch(() => {});
          }
        },
      );
      if (active.current === client && mounted.current) setPhase("listening");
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
    setPhase("ready");
  };
  const finish = async () => {
    const client = active.current;
    setPhase("finishing");
    try {
      await client?.stop();
      if (!mounted.current || active.current !== client) return;
      const next = tracker.current.passages();
      setRanges(next);
      setSelected(next.map(() => true));
      setPhase(next.length ? "matches" : "empty");
    } catch (e) {
      if (mounted.current) {
        setError(listenerError(e));
        setPhase("ready");
      }
    } finally {
      if (active.current === client) active.current = null;
      await client?.dispose().catch(() => {});
    }
  };
  const live = phase === "listening" || phase === "finishing";
  return (
    <section className="b-capture b-narrow">
      <button className="b-back" onClick={onBack}>
        <ArrowLeft size={16} />
        Back
      </button>
      <p className="b-eyebrow">FIND WHAT YOU’RE HEARING</p>
      <h1>
        {phase === "matches"
          ? "Does this sound familiar?"
          : phase === "empty"
            ? "Let’s find it another way."
            : "Listen now. Reflect afterwards."}
      </h1>
      <p className="b-lead">
        {phase === "matches"
          ? "These are possible matches. Keep the passages you recognise."
          : phase === "empty"
            ? "The listener couldn’t identify a passage confidently this time."
            : "Keep your phone near the recitation. We’ll help you find the ayahs."}
      </p>
      {error && (
        <div className="b-alert" role="alert">
          {error}
        </div>
      )}
      {phase === "matches" ? (
        <div className="b-match-panel">
          <div className="b-match-list">
            {ranges.map((p, i) => (
              <label className="b-match" key={`${p.surah}:${p.fromAyah}:${i}`}>
                <input
                  type="checkbox"
                  checked={selected[i] ?? false}
                  onChange={(e) =>
                    setSelected((s) =>
                      s.map((v, j) => (j === i ? e.target.checked : v)),
                    )
                  }
                />
                <span>
                  <strong>{passageLabel(quran, p)}</strong>
                  <span lang="ar" dir="rtl" className="b-match-arabic">
                    {quran.ayah(p.surah, p.fromAyah)?.text_uthmani}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <p className="b-small">
            Matched ayahs may include only part of what was recited. The
            listener can miss sections or mishear, especially in echoing rooms.
          </p>
          <button
            className="b-button"
            disabled={!selected.some(Boolean)}
            onClick={() => onRead(ranges.filter((_, i) => selected[i]))}
          >
            Read selected passages <ArrowRight size={17} />
          </button>
          <button className="b-text-button" onClick={onChoose}>
            Choose a different passage
          </button>
        </div>
      ) : phase === "empty" ? (
        <div className="b-listen-card">
          <div className="b-mic-disc">
            <Volume2 size={32} />
          </div>
          <p>
            Room noise, distance, or a short recording can make recognition
            difficult. You can still read and reflect.
          </p>
          <button className="b-button" onClick={onChoose}>
            Choose a passage <ArrowRight size={17} />
          </button>
          <button
            className="b-text-button"
            onClick={() => {
              setPhase("ready");
              setError("");
            }}
          >
            Try listening again
          </button>
        </div>
      ) : (
        <div className="b-listen-card">
          <div
            className={`b-mic-disc ${live ? "b-is-live" : ""}`}
            style={
              live
                ? {
                    boxShadow: `0 0 0 ${12 + level * 16}px rgba(169, 86, 52, .07)`,
                  }
                : undefined
            }
          >
            {phase === "loading" || phase === "finishing" ? (
              <LoaderCircle className="b-spin" size={32} />
            ) : (
              <Mic size={32} strokeWidth={1.5} />
            )}
          </div>
          <div className="b-listen-status" role="status">
            {phase === "loading" ? (
              <>
                <h2>{message}</h2>
                <progress
                  aria-label="Listener download progress"
                  max={1}
                  value={fraction}
                />
                <p>
                  First setup needs an internet connection and may take a few
                  minutes.
                </p>
              </>
            ) : live ? (
              <>
                <span className="b-live-tag">
                  <span />
                  {phase === "finishing" ? "Finishing…" : "Listening"} ·{" "}
                  {Math.floor(seconds / 60)}:
                  {String(seconds % 60).padStart(2, "0")}
                </span>
                <h2>
                  {ranges.length
                    ? passageLabel(quran, ranges[ranges.length - 1])
                    : "Finding the passage…"}
                </h2>
                <p>
                  {ranges.length
                    ? "Possible match found. Keep listening, or finish when you’re ready."
                    : "Let the recitation play at a natural pace."}
                </p>
              </>
            ) : (
              <>
                <h2>Your phone does the listening.</h2>
                <p>
                  Tap below, allow the microphone, then let the recitation
                  begin.
                </p>
              </>
            )}
          </div>
          {phase === "loading" ? (
            <button className="b-button b-secondary" onClick={cancel}>
              Cancel setup
            </button>
          ) : live ? (
            <button
              className="b-button"
              disabled={phase === "finishing"}
              onClick={finish}
            >
              <Square size={14} fill="currentColor" />
              Finish & read
            </button>
          ) : (
            <RecordButton onClick={start} disabled={!module} label={module ? "Start listening" : "Preparing listener…"} />
          )}
          {interrupted && (
            <p className="b-alert" role="status">
              This page was in the background. Some recitation may have been
              missed; check the matches when you finish.
            </p>
          )}
          <div className="b-listen-notes">
            <p>
              <ShieldCheck size={15} />
              Audio is processed here, never saved or uploaded.
            </p>
            <p>
              {live
                ? "Keep this page open. Locking your phone may interrupt listening."
                : "Hafs recitation · First setup downloads a 25–68 MB model."}
            </p>
          </div>
        </div>
      )}
      {phase !== "matches" && phase !== "empty" && (
        <button className="b-text-button b-manual-link" onClick={onChoose}>
          I know the passage. Let me choose it. <ArrowRight size={14} />
        </button>
      )}
    </section>
  );
}
