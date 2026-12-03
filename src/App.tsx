import RecordButton from "./RecordButton";
import { useEffect, useRef, useState, type ReactNode } from "react";
import "./styles.css";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  AudioLines,
  BookOpen,
  Check,
  CheckCheck,
  ChevronRight,
  CircleHelp,
  Clock3,
  Ear,
  Eye,
  EyeOff,
  Flower2,
  Headphones,
  House,
  Leaf,
  Link2,
  LoaderCircle,
  LockKeyhole,
  Mic,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Square,
  Sun,
  TrendingUp,
  X,
} from "lucide-react";
import type { EngineEvent, WordRef } from "@tilawa/core";
import type { Listener } from "./lib/listener";
import { listenerError } from "./lib/errors";
import {
  indexQuran,
  passageLabel,
  validPassage,
  type Passage,
  type Quran,
  type QuranRow,
} from "./lib/quran";
import {
  contextPassage,
  dueDifficulties,
  emptyProgress,
  localDay,
  readProgress,
  recordRecall,
  saveRecitation,
  STORAGE_KEY,
  type Decision,
  type Difficulty,
  type Finding,
  type Progress,
  type Recitation,
} from "./lib/progress";

type Page = "today" | "recite" | "practice" | "progress";
const kinds: Record<string, string> = {
  wrong_word: "A different word",
  omitted_word: "A word left out",
  added_word: "An extra word",
  skipped_passage: "A skipped passage",
  transition: "An ayah connection",
  self_check: "A place to revisit",
};
const arabicNumber = (n: number) => n.toLocaleString("ar-EG");
const formatTime = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function Button({
  children,
  onClick,
  variant = "primary",
  disabled = false,
  className = "",
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "ghost";
  disabled?: boolean;
  className?: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      className={`button ${variant} ${className}`}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
function Botanical() {
  return (
    <svg
      className="botanical"
      viewBox="0 0 300 320"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M38 320V145a112 112 0 0 1 224 0v175M52 320V145a98 98 0 0 1 196 0v175M66 320V145a84 84 0 0 1 168 0v175"
        stroke="currentColor"
        strokeWidth=".8"
      />
      <path
        d="M151 304c-5-75-1-122 24-201M151 262c-40-12-58-34-62-64 37 4 60 23 62 64ZM155 234c40-14 65-35 72-69-38 2-62 27-72 69Z"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path
        d="M158 201c-29-15-43-38-40-67 28 12 41 33 40 67ZM168 155c31-12 49-33 48-60-28 11-45 31-48 60ZM178 109c-19-23-18-47-7-67 19 18 21 43 7 67Z"
        fill="currentColor"
        fillOpacity=".12"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <circle cx="92" cy="98" r="3" fill="currentColor" />
      <path d="M225 260h14m-7-7v14M77 165h10m-5-5v10" stroke="currentColor" />
    </svg>
  );
}

export default function App() {
  const [quran, setQuran] = useState<Quran>();
  const [quranError, setQuranError] = useState(false);
  const [initial] = useState(readProgress);
  const [progress, setProgress] = useState(initial.progress);
  const [storageWarning, setStorageWarning] = useState(initial.warning);
  const [page, setPage] = useState<Page>("today");
  const [modal, setModal] = useState<"settings" | "about" | null>(null);
  const [toast, setToast] = useState("");
  const [passage, setPassage] = useState(progress.lastPassage);
  const [paperMode, setPaperMode] = useState(false);
  const [practiceIds, setPracticeIds] = useState<string[] | null>(null);
  const [clock, setClock] = useState(new Date());
  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 60000);
    return () => clearInterval(id);
  }, []);
  const loadQuran = () => {
    setQuranError(false);
    fetch("/quran.json")
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((rows) => setQuran(indexQuran(rows)))
      .catch(() => setQuranError(true));
  };
  useEffect(loadQuran, []);
  useEffect(() => {
    document.title = "Ayah — Your revision companion";
  }, []);
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => setToast(""), 4500);
      return () => clearTimeout(id);
    }
  }, [toast]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [page]);
  const persist = (next: Progress) => {
    setProgress(next);
    if (storageWarning) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      setStorageWarning(
        "Your browser could not save progress. Keep this tab open and export your progress from Settings.",
      );
    }
  };
  const due = dueDifficulties(progress, clock);
  const navigate = (p: Page) => {
    setPracticeIds(null);
    setPage(p);
  };
  const begin = (p = progress.lastPassage) => {
    setPaperMode(false);
    setPassage(p);
    setPage("recite");
  };
  const startPractice = (ids?: string[]) => {
    setPracticeIds(ids ?? due.slice(0, 3).map((d) => d.id));
    setPage("practice");
  };
  const download = (raw = false) => {
    const data = raw
      ? (localStorage.getItem(STORAGE_KEY) ?? JSON.stringify(progress))
      : JSON.stringify(progress, null, 2);
    const url = URL.createObjectURL(
      new Blob([data], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `ayah-progress-${localDay()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const nav = [
    { id: "today", label: "My day", icon: House },
    { id: "recite", label: "Recite", icon: Mic },
    { id: "practice", label: "My practice", icon: BookOpen },
    { id: "progress", label: "My progress", icon: TrendingUp },
  ] as const;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          href="#"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            navigate("today");
          }}
          aria-label="Ayah home"
        >
          <span className="brand-mark">
            <BookOpen size={26} strokeWidth={1.6} />
          </span>
          <span>
            Ayah<span className="brand-dot">.</span>
            <small>YOUR REVISION COMPANION</small>
          </span>
        </a>
        <div className="nav-label">A LITTLE, EVERY DAY</div>
        <nav aria-label="Main navigation">
          {nav.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-item ${page === id ? "active" : ""}`}
              onClick={() => (id === "recite" ? begin() : navigate(id))}
              aria-current={page === id ? "page" : undefined}
            >
              <Icon size={19} strokeWidth={1.7} />
              <span>{label}</span>
              {id === "practice" && due.length > 0 && (
                <span className="nav-count">{due.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-note">
          <span className="small-leaf">
            <Leaf size={19} />
          </span>
          <p>
            Small steps.
            <br />
            Lasting connection.
          </p>
          <span>
            A few mindful minutes
            <br />
            can make a difference.
          </span>
        </div>
        <div className="sidebar-bottom">
          <a className="nav-item" href="/memorize">
            <Mic size={18} /> Hidden-word recall · V2
          </a>
          <button className="nav-item" onClick={() => setModal("settings")}>
            <Settings2 size={18} />
            Settings
          </button>
          <button className="nav-item" onClick={() => setModal("about")}>
            <CircleHelp size={18} />
            About this companion
          </button>
          <div className="private-note">
            <span className="status-dot" /> Private by design
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            Your space <ChevronRight size={13} />
            <span>{nav.find((n) => n.id === page)?.label}</span>
          </div>
          <div className="topbar-right">
            <span className="device-label">
              <ShieldCheck size={15} />{" "}
              {storageWarning ? "Progress not saved" : "Saved on this device"}
            </span>
            <button
              className="avatar"
              onClick={() => setModal("settings")}
              aria-label="Open settings"
            >
              <Leaf size={19} />
            </button>
          </div>
        </header>
        <main id="main-content">
          {storageWarning && (
            <div className="notice warning" role="alert">
              {storageWarning}
              <button onClick={() => setModal("settings")}>
                Open settings
              </button>
            </div>
          )}
          {!quran ? (
            <div className="loading-state">
              {quranError ? (
                <>
                  <BookOpen />
                  <h2>The Quran text couldn’t load.</h2>
                  <p>Check your connection and try again.</p>
                  <Button onClick={loadQuran}>Try again</Button>
                </>
              ) : (
                <>
                  <LoaderCircle className="spin" />
                  <p>Preparing your space…</p>
                </>
              )}
            </div>
          ) : (
            <>
              {page === "today" && (
                <>
                  <div className="page-intro">
                    <div>
                      <p className="eyebrow">
                        <Sun size={15} /> A MOMENT FOR YOUR QURAN
                      </p>
                      <h1>Keep a little. Carry it with you.</h1>
                      <p>A quieter way to revise, reconnect, and remember.</p>
                    </div>
                    <span className="date-label">
                      {clock.toLocaleDateString("en", {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                      })}
                    </span>
                  </div>
                  <section className="hero">
                    <div className="hero-copy">
                      <span className="hero-tag">
                        <span /> YOUR DAILY PRACTICE
                      </span>
                      <h2>
                        More connection.
                        <br />
                        One ayah at a time.
                      </h2>
                      <p>
                        Recite what you know. Find the places that need a little
                        care. Leave with a simple next step.
                      </p>
                      <Button onClick={() => begin()}>
                        Begin a recitation <ArrowRight size={17} />
                      </Button>
                      <div className="hero-meta">
                        <LockKeyhole size={13} /> Just you, your Quran, and a
                        few quiet minutes.
                      </div>
                    </div>
                    <Botanical />
                    <span className="hero-arabic" lang="ar" dir="rtl">
                      تلاوة
                    </span>
                  </section>
                  <section
                    className="stats-row"
                    aria-label="Your practice at a glance"
                  >
                    <div>
                      <span className="stat-icon">
                        <BookOpen size={20} />
                      </span>
                      <div>
                        <strong>
                          {progress.sessions.length}
                          <small>recitations</small>
                        </strong>
                        <p>Every return is a beginning</p>
                      </div>
                    </div>
                    <div>
                      <span className="stat-icon amber">
                        <Link2 size={20} />
                      </span>
                      <div>
                        <strong>
                          {due.length}
                          <small>ready to revisit</small>
                        </strong>
                        <p>
                          {due.length
                            ? "A little attention goes a long way"
                            : "Your practice will grow with you"}
                        </p>
                      </div>
                    </div>
                    <div>
                      <span className="stat-icon lavender">
                        <Flower2 size={20} />
                      </span>
                      <div>
                        <strong>
                          {progress.recalls.filter((r) => r.recalled).length}
                          <small>successful recalls</small>
                        </strong>
                        <p>Building confidence, gently</p>
                      </div>
                    </div>
                  </section>
                  <div className="section-heading">
                    <div>
                      <h2>A practice that meets you here</h2>
                      <p>Choose the time and space you have today.</p>
                    </div>
                    <span className="handwritten">A little is enough.</span>
                  </div>
                  <div className="practice-grid">
                    <button
                      className="feature-card"
                      onClick={() => (due.length ? startPractice() : begin())}
                    >
                      <span className="feature-icon sage">
                        <Clock3 size={23} />
                      </span>
                      <span className="card-time">5 MINUTES</span>
                      <h3>I have five minutes</h3>
                      <p>
                        {due.length
                          ? "A small selection of your due recall checks. One focused step at a time."
                          : "Start with a familiar passage. Make room for a small, meaningful return."}
                      </p>
                      <span className="card-link">
                        {due.length
                          ? `Revisit ${Math.min(3, due.length)} ${Math.min(3, due.length) === 1 ? "place" : "places"}`
                          : "Find a quiet moment"}{" "}
                        <ArrowRight size={16} />
                      </span>
                    </button>
                    <button
                      className="feature-card"
                      onClick={() => navigate("practice")}
                    >
                      <span className="feature-icon sand">
                        <Link2 size={23} />
                      </span>
                      <span className="card-time">BUILD RECALL</span>
                      <h3>Strengthen the connections</h3>
                      <p>
                        Find your way from one ayah to the next. Practise each
                        difficult place in context.
                      </p>
                      <span className="card-link">
                        Open my practice <ArrowRight size={16} />
                      </span>
                    </button>
                    <button
                      className="feature-card paper-card"
                      onClick={() => {
                        setPassage(progress.lastPassage);
                        setPaperMode(true);
                        setPage("recite");
                      }}
                    >
                      <span className="feature-icon cream">
                        <BookOpen size={23} />
                      </span>
                      <span className="card-time">LESS SCREEN</span>
                      <h3>Your mushaf. Your rhythm.</h3>
                      <p>
                        Keep your printed Quran close. Let the companion listen,
                        and reflect afterwards.
                      </p>
                      <span className="card-link">
                        Recite with my mushaf <ArrowRight size={16} />
                      </span>
                    </button>
                  </div>
                  <section className="continue-card">
                    <span className="continue-icon">
                      <BookOpen size={25} strokeWidth={1.3} />
                    </span>
                    <div>
                      <span className="eyebrow">
                        {progress.sessions.length
                          ? "PICK UP WHERE YOU LEFT OFF"
                          : "A FAMILIAR PLACE TO BEGIN"}
                      </span>
                      <h3>{passageLabel(quran, progress.lastPassage)}</h3>
                      <p>
                        {progress.sessions.length
                          ? "Your last passage is here when you’re ready."
                          : "Choose this passage, or make the session your own."}
                      </p>
                    </div>
                    <span className="continue-arabic" lang="ar" dir="rtl">
                      {quran.surahs[progress.lastPassage.surah - 1]?.arabic}
                    </span>
                    <button
                      className="round-button"
                      onClick={() => begin()}
                      aria-label="Continue with last passage"
                    >
                      <ArrowRight size={20} />
                    </button>
                  </section>
                  <div className="gentle-footer">
                    <Leaf size={15} />
                    <span>
                      Consistency begins with coming back. You’re welcome here,
                      every time.
                    </span>
                  </div>
                </>
              )}
              {page === "recite" && (
                <Recite
                  key={`${passage.surah}:${passage.fromAyah}:${passage.toAyah}`}
                  quran={quran}
                  initial={passage}
                  initialPaper={paperMode}
                  onSaved={(session) => {
                    const next = saveRecitation(progress, session);
                    persist(next);
                    setToast("Recitation saved. Your next step is ready.");
                    const ids = next.difficulties
                      .filter((d) =>
                        session.findings.some(
                          (f) =>
                            f.decision === "confirmed" &&
                            f.surah === d.surah &&
                            f.ayah === d.ayah,
                        ),
                      )
                      .map((d) => d.id);
                    setPracticeIds(ids.length ? ids.slice(0, 3) : null);
                    setPage(ids.length ? "practice" : "today");
                  }}
                />
              )}
              {page === "practice" && (
                <Practice
                  quran={quran}
                  progress={progress}
                  selectedIds={practiceIds}
                  onRecall={(id, recalled) =>
                    persist(recordRecall(progress, id, recalled))
                  }
                  onBegin={begin}
                  onSelect={setPracticeIds}
                />
              )}
              {page === "progress" && (
                <ProgressPage
                  quran={quran}
                  progress={progress}
                  onBegin={begin}
                  onExport={() => download()}
                />
              )}
            </>
          )}
        </main>
        <footer className="app-footer">
          <a href="/journal">Open listening journal</a>
          <button onClick={() => setModal("about")}>
            Hafs recitation · Powered by Tilawa <ArrowRight size={12} />
          </button>
        </footer>
      </div>
      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          {toast}
          <button
            onClick={() => setToast("")}
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      )}
      {modal && (
        <Modal
          title={
            modal === "settings"
              ? "Your space, your settings"
              : "A thoughtful companion"
          }
          onClose={() => setModal(null)}
        >
          {modal === "settings" ? (
            <Settings
              progress={progress}
              onExport={() => download()}
              onRawExport={() => download(true)}
              onReset={() => {
                localStorage.removeItem(STORAGE_KEY);
                setProgress(emptyProgress());
                setStorageWarning(null);
                setPage("today");
                setModal(null);
                setToast("Local progress has been reset.");
              }}
            />
          ) : (
            <>
              <div className="modal-emblem">
                <Leaf />
              </div>
              <p>
                Ayah helps you turn a recitation into a small,
                personal practice plan. Listen, reflect, and revisit the places
                you confirm need attention.
              </p>
              <h3>A listener, with limits</h3>
              <p>
                The preview listening engine supports Hafs memorization. It does
                not assess tajweed or pronunciation, and children’s voices and
                fast hadr recitation are not supported. Always confirm
                suggestions yourself and ask a qualified teacher about
                recitation questions.
              </p>
              <h3>Private, by design</h3>
              <p>
                Audio is processed on this device and is not recorded or
                uploaded. Your practice history stays in this browser. The first
                listening session downloads a model (about 25–68 MB), then
                caches it where your browser permits. Model loading still needs
                internet if cached files are unavailable.
              </p>
              <h3>Sources & acknowledgements</h3>
              <p>
                Quran text:{" "}
                <a href="https://tanzil.net" target="_blank" rel="noreferrer">
                  Tanzil
                </a>
                , reproduced from Tilawa’s bundled Uthmani text. Engine:{" "}
                <a
                  href="https://github.com/yazinsai/tilawa"
                  target="_blank"
                  rel="noreferrer"
                >
                  Tilawa
                </a>{" "}
                (MIT). Model weights: CC BY 4.0; training contributions from
                Tarteel and QUD Technologies.{" "}
                <a href="/TILAWA-NOTICE.md" target="_blank">
                  Full notices
                </a>{" "}
                ·{" "}
                <a href="/TILAWA-LICENSE" target="_blank">
                  Engine license
                </a>
                .
              </p>
              <p className="muted">
                This companion is an independent project using the Tilawa SDK.
              </p>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}

function PassagePicker({
  quran,
  value,
  onChange,
  disabled,
}: {
  quran: Quran;
  value: Passage;
  onChange: (p: Passage) => void;
  disabled: boolean;
}) {
  return (
    <div className="passage-picker">
      <label>
        Surah
        <select
          value={value.surah}
          disabled={disabled}
          onChange={(e) => {
            const s = Number(e.target.value);
            onChange({
              surah: s,
              fromAyah: 1,
              toAyah: Math.min(7, quran.surahs[s - 1].count),
            });
          }}
        >
          {quran.surahs.map((s) => (
            <option key={s.number} value={s.number}>
              {s.number}. {s.name} — {s.arabic}
            </option>
          ))}
        </select>
      </label>
      <label>
        From ayah
        <input
          type="number"
          min={1}
          max={quran.surahs[value.surah - 1].count}
          value={value.fromAyah || ""}
          disabled={disabled}
          onChange={(e) =>
            onChange({ ...value, fromAyah: Number(e.target.value) })
          }
        />
      </label>
      <span className="picker-dash">—</span>
      <label>
        To ayah
        <input
          type="number"
          min={value.fromAyah || 1}
          max={quran.surahs[value.surah - 1].count}
          value={value.toAyah || ""}
          disabled={disabled}
          onChange={(e) =>
            onChange({ ...value, toAyah: Number(e.target.value) })
          }
        />
      </label>
    </div>
  );
}

function QuranPassage({
  quran,
  passage,
  highlight,
  focusAyah,
  hidden = false,
}: {
  quran: Quran;
  passage: Passage;
  highlight?: WordRef;
  focusAyah?: number;
  hidden?: boolean;
}) {
  if (hidden)
    return (
      <div className="hidden-passage">
        <BookOpen size={38} strokeWidth={1.2} />
        <h3>Let your memory lead.</h3>
        <p>
          Your text is tucked away. Take your time,
          <br />
          and recite at your own pace.
        </p>
        <span className="arabic-filigree">✧</span>
      </div>
    );
  return (
    <div className="quran-passage" dir="rtl" lang="ar">
      {quran.rows
        .filter(
          (r) =>
            r.surah === passage.surah &&
            r.ayah >= passage.fromAyah &&
            r.ayah <= passage.toAyah,
        )
        .map((row) => (
          <p
            key={row.ayah}
            className={focusAyah === row.ayah ? "focus-ayah" : ""}
          >
            <AyahText
              row={row}
              word={
                highlight?.surah === row.surah && highlight.ayah === row.ayah
                  ? highlight.word
                  : undefined
              }
            />
            <span className="ayah-number" aria-label={`Ayah ${row.ayah}`}>
              {arabicNumber(row.ayah)}
            </span>
          </p>
        ))}
    </div>
  );
}

function AyahText({ row, word }: { row?: QuranRow; word?: number }) {
  if (!row) return null;
  const range = word ? row.wordRanges[word - 1] : undefined;
  if (!range) return <>{row.text_uthmani}</>;
  return (
    <>
      {row.text_uthmani.slice(0, range[0])}
      <span className="current-word">
        {row.text_uthmani.slice(range[0], range[1])}
      </span>
      {row.text_uthmani.slice(range[1])}
    </>
  );
}

function Recite({
  quran,
  initial,
  initialPaper,
  onSaved,
}: {
  quran: Quran;
  initial: Passage;
  initialPaper: boolean;
  onSaved: (session: Recitation) => void;
}) {
  const [passage, setPassage] = useState(initial);
  const [mode, setMode] = useState<"screen" | "paper">(
    initialPaper ? "paper" : "screen",
  );
  const [hide, setHide] = useState(false);
  const [status, setStatus] = useState<
    "ready" | "loading" | "listening" | "manual" | "finishing" | "review"
  >("ready");
  const [load, setLoad] = useState("Preparing the listener…");
  const [fraction, setFraction] = useState(0);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState<WordRef>();
  const [tracking, setTracking] = useState("Waiting for your recitation");
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [reviewAyah, setReviewAyah] = useState(initial.fromAyah);
  const [reviewKind, setReviewKind] = useState("self_check");
  const [demo, setDemo] = useState(false);
  const [listenerModule, setListenerModule] =
    useState<typeof import("./lib/listener")>();
  const listener = useRef<Listener | null>(null);
  const events = useRef(new Map<string, Finding>());
  const heard = useRef(false);
  const mounted = useRef(true);
  const source = useRef<"microphone" | "self-check">("microphone");
  const sessionId = useRef(crypto.randomUUID());
  const busy = status !== "ready";
  const valid = validPassage(quran, passage);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void listener.current?.dispose();
    };
  }, []);
  useEffect(() => {
    import("./lib/listener")
      .then((module) => {
        if (mounted.current) setListenerModule(module);
      })
      .catch(() => {
        if (mounted.current)
          setError(
            "The listening code could not load. Reload this page to retry, or practise with a self-check.",
          );
      });
  }, []);
  useEffect(() => {
    if (status === "listening" || status === "manual") {
      const id = setInterval(() => setSeconds((s) => s + 1), 1000);
      return () => clearInterval(id);
    }
  }, [status]);
  const reset = () => {
    void listener.current?.dispose();
    listener.current = null;
    events.current.clear();
    heard.current = false;
    sessionId.current = crypto.randomUUID();
    setStatus("ready");
    setFindings([]);
    setSeconds(0);
    setError("");
    setDemo(false);
    setCurrent(undefined);
  };
  const start = async () => {
    if (!valid || !listenerModule) return;
    setError("");
    setStatus("loading");
    setFraction(0);
    events.current.clear();
    heard.current = false;
    source.current = "microphone";
    const client = new listenerModule.Listener();
    listener.current = client;
    const onEvent = (event: EngineEvent) => {
      if (!mounted.current || listener.current !== client) return;
      if (event.type === "position") {
        setTracking(
          event.state === "locked"
            ? "Following your recitation"
            : event.state === "lost"
              ? "Finding your place again…"
              : "Listening for your place…",
        );
        if (event.state === "locked" && event.observed[0]) {
          heard.current = true;
          setCurrent(event.observed[0].word);
        }
      }
      if (event.type === "checker") {
        if (event.state === "confirmed" || event.state === "resolved")
          events.current.set(event.id, {
            id: event.id,
            ...event.location,
            kind: event.errorClass,
            resolved: event.state === "resolved",
          });
        else events.current.delete(event.id);
      }
    };
    try {
      await client.start(
        passage,
        (p) => {
          if (mounted.current) {
            setLoad(
              p.stage === "warmup"
                ? "Warming up your listener…"
                : `${p.fromCache ? "Loading" : "Downloading"} ${p.stage === "model" ? "the listening model" : "the Quran reference"}…`,
            );
            setFraction(p.fraction);
          }
        },
        onEvent,
        (db) => {
          if (mounted.current)
            setLevel(Math.max(0, Math.min(1, (db + 60) / 60)));
        },
        (e) => {
          if (mounted.current && listener.current === client) {
            setError(listenerError(e));
            setStatus("ready");
            void client.dispose();
          }
        },
      );
      if (mounted.current && listener.current === client)
        setStatus("listening");
    } catch (e) {
      if (mounted.current && listener.current === client) {
        setError(listenerError(e));
        setStatus("ready");
      }
    }
  };
  const finish = async () => {
    setStatus("finishing");
    try {
      await listener.current?.stop();
      if (!mounted.current) return;
      setFindings(
        [...events.current.values()].sort(
          (a, b) => a.ayah - b.ayah || a.word - b.word,
        ),
      );
      setReviewAyah(passage.fromAyah);
      setStatus("review");
    } catch (e) {
      if (mounted.current) {
        setError(listenerError(e));
        setStatus("ready");
      }
    } finally {
      await listener.current?.dispose();
      listener.current = null;
    }
  };
  const cancel = () => {
    const client = listener.current;
    listener.current = null;
    void client?.dispose();
    setStatus("ready");
  };
  const addFinding = () =>
    setFindings((f) => [
      ...f,
      {
        id: crypto.randomUUID(),
        surah: passage.surah,
        ayah: reviewAyah,
        word: 1,
        kind: reviewKind,
        decision: "confirmed",
      },
    ]);
  const decide = (id: string, decision: Decision) =>
    setFindings((fs) => fs.map((f) => (f.id === id ? { ...f, decision } : f)));
  const allReviewed = findings.every((f) => f.decision);

  return (
    <>
      <div className="page-intro">
        <div>
          <p className="eyebrow">
            <Mic size={15} /> RECITE & REFLECT
          </p>
          <h1>
            {status === "review"
              ? "A little reflection. A clear next step."
              : "Make space for your recitation."}
          </h1>
          <p>
            {status === "review"
              ? "You know your recitation best. Tell us what needs another look."
              : "Choose a passage you know, and settle into your own rhythm."}
          </p>
        </div>
      </div>
      {error && (
        <div className="notice warning" role="alert">
          {error}
        </div>
      )}
      {status === "review" ? (
        <>
          {demo && (
            <div className="notice">
              Guided example · These suggestions are illustrative. Nothing from
              this example is saved.
            </div>
          )}
          <div className="review-summary">
            <span className="feature-icon sage">
              <CheckCheck size={24} />
            </span>
            <div>
              <h2>{passageLabel(quran, passage)}</h2>
              <p>
                {demo
                  ? "Example recitation"
                  : `${formatTime(seconds)} · ${source.current === "microphone" ? "On-device listening" : "Self-check"}`}{" "}
                · {findings.length} {findings.length === 1 ? "place" : "places"}{" "}
                to reflect on
              </p>
            </div>
          </div>
          {!demo && source.current === "microphone" && !heard.current && (
            <div className="notice warning">
              The listener did not identify a reliable position in this passage.
              This is not an accuracy result. You can note difficulties yourself
              or try another recitation.
            </div>
          )}
          {findings.length === 0 && (
            <div className="empty-state compact">
              <Leaf size={30} />
              <h3>
                {source.current === "self-check"
                  ? "How did that feel?"
                  : "No possible mistakes were flagged."}
              </h3>
              <p>
                {source.current === "self-check"
                  ? "Add any place you’d like to revisit below, or save your session."
                  : "This does not guarantee a mistake-free recitation. Add anything you noticed below."}
              </p>
            </div>
          )}
          <div className="review-list">
            {findings.map((f, i) => (
              <article className="review-card" key={f.id}>
                <div className="review-card-header">
                  <span className="step-number">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div>
                    <h3>{kinds[f.kind] ?? "A place to revisit"}</h3>
                    <p>
                      Ayah {f.ayah} · word {f.word}
                      {f.resolved ? " · A possible self-correction" : ""}
                    </p>
                  </div>
                  <span className={`pill ${f.decision ? "green" : ""}`}>
                    {f.decision ? "Reviewed" : "Needs your review"}
                  </span>
                </div>
                <div className="review-arabic" dir="rtl" lang="ar">
                  <AyahText row={quran.ayah(f.surah, f.ayah)} word={f.word} />
                </div>
                <div className="decision-buttons">
                  {(
                    [
                      {
                        value: "confirmed",
                        label: "Yes, practise this",
                        icon: Check,
                      },
                      {
                        value: "corrected",
                        label: "I corrected myself",
                        icon: RotateCcw,
                      },
                      {
                        value: "misheard",
                        label: "The app misheard",
                        icon: Ear,
                      },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.value}
                      aria-pressed={f.decision === d.value}
                      className={f.decision === d.value ? "selected" : ""}
                      onClick={() => decide(f.id, d.value)}
                    >
                      <d.icon size={15} />
                      {d.label}
                    </button>
                  ))}
                </div>
              </article>
            ))}
          </div>
          {!demo && (
            <div className="manual-finding">
              <h3>Something else you’d like to revisit?</h3>
              <div>
                <label>
                  Ayah
                  <select
                    aria-label="Ayah"
                    value={reviewAyah}
                    onChange={(e) => setReviewAyah(Number(e.target.value))}
                  >
                    {Array.from(
                      { length: passage.toAyah - passage.fromAyah + 1 },
                      (_, i) => passage.fromAyah + i,
                    ).map((a) => (
                      <option key={a}>{a}</option>
                    ))}
                  </select>
                </label>
                <label>
                  What felt difficult?
                  <select
                    aria-label="What felt difficult?"
                    value={reviewKind}
                    onChange={(e) => setReviewKind(e.target.value)}
                  >
                    <option value="self_check">Recalling this ayah</option>
                    <option value="transition">
                      Connecting into this ayah
                    </option>
                  </select>
                </label>
                <Button variant="secondary" onClick={addFinding}>
                  Add to practice <ArrowRight size={15} />
                </Button>
              </div>
            </div>
          )}
          <div className="review-actions">
            <Button variant="ghost" onClick={reset}>
              <ArrowLeft size={16} />
              {demo ? "Leave example" : "Recite again"}
            </Button>
            <div>
              {!allReviewed && (
                <span className="muted">
                  Review each suggestion to continue.
                </span>
              )}
              <Button
                disabled={!allReviewed}
                onClick={() =>
                  demo
                    ? reset()
                    : onSaved({
                        id: sessionId.current,
                        passage,
                        at: new Date().toISOString(),
                        seconds,
                        source: source.current,
                        findings,
                        tracked: heard.current,
                      })
                }
              >
                {demo
                  ? "Try my own recitation"
                  : findings.some((f) => f.decision === "confirmed")
                    ? "Save & build my practice"
                    : "Save recitation"}
                <ArrowRight size={16} />
              </Button>
            </div>
          </div>
        </>
      ) : (
        <div className="recite-layout">
          <div className="recite-main">
            <section className="panel">
              <div className="panel-heading">
                <h2>Your passage</h2>
                <span className="pill">Hafs</span>
              </div>
              <PassagePicker
                quran={quran}
                value={passage}
                onChange={setPassage}
                disabled={busy}
              />
              {!valid && (
                <p role="alert" className="field-error">
                  Choose a valid range from 1 to{" "}
                  {quran.surahs[passage.surah - 1].count}. The ending ayah must
                  come after the starting ayah.
                </p>
              )}
              <div className="reading-controls">
                <div className="segmented" aria-label="Reading mode">
                  <button
                    aria-pressed={mode === "screen"}
                    className={mode === "screen" ? "selected" : ""}
                    onClick={() => setMode("screen")}
                  >
                    <BookOpen size={15} />
                    On screen
                  </button>
                  <button
                    aria-pressed={mode === "paper"}
                    className={mode === "paper" ? "selected" : ""}
                    onClick={() => setMode("paper")}
                  >
                    <Leaf size={15} />
                    Paper mushaf
                  </button>
                </div>
                {mode === "screen" && (
                  <button
                    className="text-button"
                    onClick={() => setHide(!hide)}
                  >
                    {hide ? <Eye size={16} /> : <EyeOff size={16} />}
                    {hide ? "Show text" : "Hide text"}
                  </button>
                )}
              </div>
              {valid && (
                <QuranPassage
                  quran={quran}
                  passage={passage}
                  highlight={current}
                  hidden={mode === "paper" || hide}
                />
              )}
              <div className="quran-source">
                Uthmani text ·{" "}
                <a href="https://tanzil.net" target="_blank" rel="noreferrer">
                  Tanzil
                </a>
              </div>
            </section>
            <div className="listening-bar" aria-live="polite">
              {status === "loading" ? (
                <>
                  <LoaderCircle className="spin" size={22} />
                  <div className="loading-copy">
                    <strong>{load}</strong>
                    <progress value={fraction} max={1} />
                    <span>
                      First setup can take a minute. Audio stays on this device.
                    </span>
                  </div>
                  <Button variant="ghost" onClick={cancel}>
                    Cancel
                  </Button>
                </>
              ) : status === "listening" ||
                status === "manual" ||
                status === "finishing" ? (
                <>
                  <span className="listening-indicator">
                    <AudioLines
                      size={25}
                      style={{
                        opacity: status === "manual" ? 0.5 : 0.4 + level * 0.6,
                      }}
                    />
                  </span>
                  <div>
                    <strong>
                      {status === "finishing"
                        ? "Finishing your recitation…"
                        : status === "manual"
                          ? "Self-check in progress"
                          : tracking}
                    </strong>
                    <p>
                      {formatTime(seconds)} ·{" "}
                      {status === "manual"
                        ? "Recite, then reflect on what felt difficult."
                        : mode === "paper"
                          ? "Keep your attention on your mushaf."
                          : current
                            ? `Ayah ${current.ayah}, word ${current.word}`
                            : "Begin when you’re ready."}
                    </p>
                  </div>
                  <Button disabled={status === "finishing"} onClick={finish}>
                    <Square size={14} fill="currentColor" />
                    Finish
                  </Button>
                </>
              ) : (
                <>
                  <span className="listening-indicator">
                    <Mic size={23} />
                  </span>
                  <div>
                    <strong>Ready when you are.</strong>
                    <p>Your recitation stays with you.</p>
                  </div>
                  <RecordButton onClick={start} disabled={!valid || !listenerModule} />
                </>
              )}
            </div>
            {status === "ready" && (
              <div className="alternative-actions">
                <button
                  className="text-button"
                  disabled={!valid}
                  onClick={() => {
                    source.current = "self-check";
                    events.current.clear();
                    heard.current = false;
                    setError("");
                    setStatus("manual");
                    setSeconds(0);
                  }}
                >
                  Practise without a microphone <ArrowRight size={14} />
                </button>
                <button
                  className="text-button"
                  onClick={() => {
                    setPassage({ surah: 1, fromAyah: 1, toAyah: 7 });
                    setFindings([
                      {
                        id: "example-1",
                        surah: 1,
                        ayah: 5,
                        word: 1,
                        kind: "wrong_word",
                      },
                      {
                        id: "example-2",
                        surah: 1,
                        ayah: 6,
                        word: 1,
                        kind: "omitted_word",
                        resolved: true,
                      },
                    ]);
                    setDemo(true);
                    setStatus("review");
                  }}
                >
                  Explore an example
                </button>
              </div>
            )}
          </div>
          <aside className="recite-aside">
            <div className="aside-icon">
              <Headphones size={25} strokeWidth={1.4} />
            </div>
            <h3>
              Just recite.
              <br />
              We’ll reflect afterwards.
            </h3>
            <ol>
              <li>
                <span>1</span>
                <div>
                  <strong>Choose something familiar</strong>
                  <p>This is a space to revise what you already know.</p>
                </div>
              </li>
              <li>
                <span>2</span>
                <div>
                  <strong>Take your time</strong>
                  <p>
                    A quiet room and a natural pace help the listener follow
                    you.
                  </p>
                </div>
              </li>
              <li>
                <span>3</span>
                <div>
                  <strong>Make it your practice</strong>
                  <p>
                    Confirm what needs attention. Only those places enter your
                    plan.
                  </p>
                </div>
              </li>
            </ol>
            <div className="aside-note">
              <ShieldCheck size={18} />
              <p>
                Hafs memorization only. The listener may mishear and does not
                assess tajweed or pronunciation.
              </p>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

function Practice({
  quran,
  progress,
  selectedIds,
  onRecall,
  onBegin,
  onSelect,
}: {
  quran: Quran;
  progress: Progress;
  selectedIds: string[] | null;
  onRecall: (id: string, recalled: boolean) => void;
  onBegin: (p?: Passage) => void;
  onSelect: (ids: string[] | null) => void;
}) {
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState<"read" | "recall" | "check">("read");
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    setIndex(0);
    setStep("read");
    setFinished(false);
  }, [selectedIds]);
  const selected = (selectedIds ?? [])
    .map((id) => progress.difficulties.find((d) => d.id === id))
    .filter((d): d is Difficulty => !!d);
  const due = dueDifficulties(progress);
  const item = selected[index];
  const answer = (recalled: boolean) => {
    onRecall(item.id, recalled);
    if (index + 1 >= selected.length) setFinished(true);
    else {
      setIndex((i) => i + 1);
      setStep("read");
    }
  };
  return (
    <>
      <div className="page-intro">
        <div>
          <p className="eyebrow">
            <Link2 size={15} /> SMALL STEPS, STRONGER RECALL
          </p>
          <h1>
            {selected.length
              ? "Give this connection a little care."
              : "Your practice, made personal."}
          </h1>
          <p>
            Surrounding ayahs help you remember the way in, and the way forward.
          </p>
        </div>
      </div>
      {selected.length > 0 ? (
        finished ? (
          <section className="empty-state completion">
            <span className="completion-icon">
              <Flower2 size={38} />
            </span>
            <p className="eyebrow">A LITTLE STRONGER THAN BEFORE</p>
            <h2>You made time for your Quran.</h2>
            <p>
              You revisited {selected.length}{" "}
              {selected.length === 1 ? "place" : "places"}. Your next recall
              checks are scheduled.
              <br />
              Come back tomorrow for a fresh start without hints.
            </p>
            <Button onClick={() => onSelect(null)}>
              Back to my practice <ArrowRight size={16} />
            </Button>
          </section>
        ) : (
          <section className="exercise">
            <div className="exercise-header">
              <button className="text-button" onClick={() => onSelect(null)}>
                <ArrowLeft size={15} />
                All practice
              </button>
              <span>
                {index + 1} of {selected.length} places
              </span>
            </div>
            <div className="exercise-title">
              <span className="feature-icon sand">
                <Link2 />
              </span>
              <div>
                <h2>
                  {quran.surahs[item.surah - 1].name} · ayah {item.ayah}
                </h2>
                <p>
                  {kinds[item.kind] ?? "A place to revisit"} ·{" "}
                  {item.occurrences === 1
                    ? "Noticed once"
                    : `Noticed in ${item.occurrences} sessions`}
                </p>
              </div>
            </div>
            <div className="exercise-steps">
              {["Read in context", "Recall without hints", "Reflect"].map(
                (label, i) => (
                  <span
                    key={label}
                    className={
                      ["read", "recall", "check"].indexOf(step) === i
                        ? "active"
                        : ""
                    }
                  >
                    <b>{i + 1}</b>
                    {label}
                  </span>
                ),
              )}
            </div>
            <p className="exercise-instruction">
              {step === "read"
                ? "Read these ayahs slowly. Notice how the passage enters and leaves your difficult place."
                : step === "recall"
                  ? "Recite the whole passage from memory, including the connections. This is a self-check; the microphone is off."
                  : "Compare with the text. Did you recall the passage and its connections without help?"}
            </p>
            <QuranPassage
              quran={quran}
              passage={contextPassage(item, quran.surahs[item.surah - 1].count)}
              focusAyah={item.ayah}
              hidden={step === "recall"}
            />
            <div className="exercise-actions">
              {step === "read" ? (
                <Button onClick={() => setStep("recall")}>
                  <EyeOff size={16} />
                  Hide text & recall
                </Button>
              ) : step === "recall" ? (
                <Button onClick={() => setStep("check")}>
                  <Eye size={16} />
                  Reveal & check
                </Button>
              ) : (
                <>
                  <Button variant="secondary" onClick={() => answer(false)}>
                    <RotateCcw size={16} />
                    Needs more practice
                  </Button>
                  <Button onClick={() => answer(true)}>
                    <Check size={16} />I recalled it
                  </Button>
                </>
              )}
            </div>
          </section>
        )
      ) : (
        <>
          <div className="practice-banner">
            <div>
              <span className="eyebrow">YOUR NEXT SMALL STEP</span>
              <h2>
                {due.length
                  ? `${due.length} ${due.length === 1 ? "place is" : "places are"} ready to revisit.`
                  : progress.difficulties.length
                    ? "You’re up to date for today."
                    : "Your plan starts with a recitation."}
              </h2>
              <p>
                {due.length
                  ? "Take up to three places into a focused five-minute session."
                  : progress.difficulties.length
                    ? "Let some time pass, then return for a fresh recall check."
                    : "Confirm a difficult place after reciting, and we’ll prepare an exercise around it."}
              </p>
            </div>
            <Button
              onClick={() =>
                due.length
                  ? onSelect(due.slice(0, 3).map((d) => d.id))
                  : onBegin()
              }
            >
              {due.length ? "Begin five-minute practice" : "Begin a recitation"}
              <ArrowRight size={16} />
            </Button>
          </div>
          {progress.difficulties.length ? (
            <div className="difficulty-list">
              {[...progress.difficulties]
                .sort((a, b) => a.due.localeCompare(b.due))
                .map((d) => (
                  <article className="difficulty-card" key={d.id}>
                    <span className="feature-icon sand">
                      <Link2 size={20} />
                    </span>
                    <div>
                      <h3>
                        {quran.surahs[d.surah - 1].name} · ayah {d.ayah}
                      </h3>
                      <p>
                        {kinds[d.kind] ?? "A place to revisit"} ·{" "}
                        {d.occurrences} confirmed{" "}
                        {d.occurrences === 1 ? "session" : "sessions"}
                      </p>
                    </div>
                    <span
                      className={`pill ${d.due <= localDay() ? "green" : ""}`}
                    >
                      {d.due <= localDay()
                        ? "Ready today"
                        : `Next: ${new Date(`${d.due}T12:00:00`).toLocaleDateString("en", { day: "numeric", month: "short" })}`}
                    </span>
                    <Button variant="ghost" onClick={() => onSelect([d.id])}>
                      Practise <ArrowRight size={16} />
                    </Button>
                  </article>
                ))}
            </div>
          ) : (
            <div className="empty-state">
              <span className="empty-illustration">
                <BookOpen size={46} strokeWidth={1.1} />
                <Leaf size={23} />
              </span>
              <h2>Every connection has a beginning.</h2>
              <p>
                Your confirmed difficulties will appear here.
                <br />
                No scores to chase. Just a useful next step.
              </p>
            </div>
          )}
        </>
      )}
    </>
  );
}

function ProgressPage({
  quran,
  progress,
  onBegin,
  onExport,
}: {
  quran: Quran;
  progress: Progress;
  onBegin: (p: Passage) => void;
  onExport: () => void;
}) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    return d;
  });
  const sessions = [...progress.sessions].reverse();
  return (
    <>
      <div className="page-intro">
        <div>
          <p className="eyebrow">
            <TrendingUp size={15} /> YOUR JOURNEY, AT YOUR PACE
          </p>
          <h1>Notice the small returns.</h1>
          <p>A record of your effort, and the places you’re giving care.</p>
        </div>
        <Button variant="secondary" onClick={onExport}>
          <ArrowDownToLine size={16} />
          Export progress
        </Button>
      </div>
      <div className="progress-grid">
        <section className="panel">
          <div className="panel-heading">
            <h2>The last seven days</h2>
            <span className="pill">Recitations</span>
          </div>
          <div className="week-chart">
            {days.map((d) => {
              const n = sessions.filter(
                (s) => localDay(new Date(s.at)) === localDay(d),
              ).length;
              const max = Math.max(
                1,
                ...days.map(
                  (day) =>
                    sessions.filter(
                      (s) => localDay(new Date(s.at)) === localDay(day),
                    ).length,
                ),
              );
              return (
                <div key={localDay(d)}>
                  <span>{n}</span>
                  <div className="bar-track">
                    <div
                      style={{ height: n ? `${(n / max) * 100}%` : "3px" }}
                    />
                  </div>
                  <small>
                    {d.toLocaleDateString("en", { weekday: "short" })}
                  </small>
                </div>
              );
            })}
          </div>
        </section>
        <section className="panel recall-overview">
          <span className="feature-icon sage">
            <Flower2 size={26} />
          </span>
          <h2>
            {progress.recalls.filter((r) => r.recalled).length}
            <small>successful self-checks</small>
          </h2>
          <p>
            Across {progress.recalls.length} recall attempts. These are your
            reflections, not a pronunciation or tajweed score.
          </p>
          <div className="recall-count">
            <Link2 size={16} />
            {progress.difficulties.filter((d) => d.occurrences > 1).length}{" "}
            places noticed in more than one session
          </div>
        </section>
      </div>
      <div className="section-heading">
        <div>
          <h2>Your recitations</h2>
          <p>Pick a passage to return to whenever you’re ready.</p>
        </div>
        <span className="pill">{sessions.length} total</span>
      </div>
      {sessions.length ? (
        <div className="history-list">
          {sessions.map((s) => (
            <article className="history-item" key={s.id}>
              <span className="history-icon">
                <BookOpen size={20} />
              </span>
              <div>
                <h3>{passageLabel(quran, s.passage)}</h3>
                <p>
                  {new Date(s.at).toLocaleDateString("en", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}{" "}
                  · {formatTime(s.seconds)} ·{" "}
                  {s.source === "self-check"
                    ? "Self-check"
                    : "On-device listening"}
                </p>
              </div>
              <span className="history-detail">
                {s.findings.filter((f) => f.decision === "confirmed").length}{" "}
                confirmed{" "}
                {s.findings.filter((f) => f.decision === "confirmed").length ===
                1
                  ? "difficulty"
                  : "difficulties"}
              </span>
              <button
                className="round-button"
                onClick={() => onBegin(s.passage)}
                aria-label={`Recite ${passageLabel(quran, s.passage)} again`}
              >
                <ArrowRight size={17} />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state compact">
          <BookOpen size={34} strokeWidth={1.3} />
          <h3>Your first return starts here.</h3>
          <p>Complete a recitation to begin your history.</p>
          <Button onClick={() => onBegin(progress.lastPassage)}>
            Begin a recitation <ArrowRight size={16} />
          </Button>
        </div>
      )}
    </>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    const previous = document.activeElement as HTMLElement;
    return () => {
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-inner">
        <div className="modal-header">
          <h2>{title}</h2>
          <button
            className="round-button"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Settings({
  progress,
  onExport,
  onRawExport,
  onReset,
}: {
  progress: Progress;
  onExport: () => void;
  onRawExport: () => void;
  onReset: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <div className="settings-section">
        <ShieldCheck size={23} />
        <div>
          <h3>Kept on this device</h3>
          <p>
            {progress.sessions.length} recitations and{" "}
            {progress.difficulties.length} practice places. Audio is never
            saved. Browser data clearing will remove this history.
          </p>
        </div>
      </div>
      <div className="settings-section">
        <ArrowDownToLine size={23} />
        <div>
          <h3>Take your progress with you</h3>
          <p>
            Download a JSON copy for your records. It includes your reflections
            and practice dates, with no audio.
          </p>
          <Button variant="secondary" onClick={onExport}>
            Export progress
          </Button>
          <button className="text-button raw-export" onClick={onRawExport}>
            Export original stored data
          </button>
        </div>
      </div>
      <div className="settings-section">
        <RotateCcw size={23} />
        <div>
          <h3>A fresh start</h3>
          <p>
            Remove all saved recitations and practice history from this browser.
          </p>
          {confirm ? (
            <div className="reset-confirm">
              <p>
                This cannot be undone. Export first if you want to keep a copy.
              </p>
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                Keep my progress
              </Button>
              <button
                className="danger-button"
                onClick={() => {
                  try {
                    onReset();
                  } catch {
                    setError(
                      "Your browser did not allow the reset. Please clear site data in browser settings.",
                    );
                  }
                }}
              >
                Delete local progress
              </button>
            </div>
          ) : (
            <button
              className="text-button danger"
              onClick={() => setConfirm(true)}
            >
              Reset local progress
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      </div>
      <p className="muted">
        Recall checks follow a simple 1, 3, 7, 14, then 30-day schedule after
        consecutive successful self-checks. A difficult attempt returns
        tomorrow.
      </p>
    </>
  );
}
