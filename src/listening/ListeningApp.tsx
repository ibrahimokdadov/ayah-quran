import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  AudioLines,
  BookOpen,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Headphones,
  Info,
  Leaf,
  LoaderCircle,
  Mic,
  PenLine,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { passageLabel, type Passage } from "../lib/quran";
import {
  ayahKey,
  loadReadingData,
  passageRows,
  TRANSLATION,
  validRange,
  type ReadingData,
} from "./data";
import {
  emptyJournal,
  exportJournal,
  JOURNAL_KEY,
  readJournal,
  upsertEntry,
  type Journal,
  type JournalEntry,
} from "./journal";
import ListeningCapture from "./ListeningCapture";
import "./listening.css";

type Screen = "home" | "choose" | "listen" | "read" | "journal";
const featured: Passage = { surah: 94, fromAyah: 5, toAyah: 6 };
const entryLabel = (data: ReadingData, entry: JournalEntry) =>
  entry.passages.map((p) => passageLabel(data.quran, p)).join(" · ");
const dateLabel = (value: string) =>
  new Date(value).toLocaleDateString("en", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

export default function ListeningApp() {
  const [data, setData] = useState<ReadingData>();
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [screen, setScreen] = useState<Screen>("home");
  const [initial] = useState(readJournal);
  const [journal, setJournal] = useState(initial.journal);
  const [storageIssue, setStorageIssue] = useState(initial.issue);
  const [saveError, setSaveError] = useState("");
  const [draft, setDraft] = useState<JournalEntry>();
  const [picker, setPicker] = useState<Passage>({
    surah: 1,
    fromAyah: 1,
    toAyah: 7,
  });
  const [dialog, setDialog] = useState<"about" | "delete" | "reset" | null>(
    null,
  );
  const [toast, setToast] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setLoadError(false);
    loadReadingData(controller.signal)
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true);
      });
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => {
    document.title = "Ayah — Your listening journal";
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [screen]);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(""), 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  const savedEntry = journal.entries.find((e) => e.id === draft?.id);
  const isSaved =
    !!savedEntry &&
    savedEntry.reflection === draft?.reflection &&
    JSON.stringify(savedEntry.passages) === JSON.stringify(draft.passages);
  useEffect(() => {
    if (!draft?.reflection || isSaved) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [draft?.reflection, isSaved]);
  const persist = (next: Journal) => {
    if (storageIssue) {
      setSaveError(
        "Please resolve the journal storage issue above before saving. Your reflection is still here.",
      );
      return false;
    }
    try {
      localStorage.setItem(JOURNAL_KEY, JSON.stringify(next));
      setJournal(next);
      setSaveError("");
      return true;
    } catch {
      setSaveError(
        "Your browser couldn’t save this change. Your reflection is still here; copy it before closing the page, or export your journal.",
      );
      return false;
    }
  };
  const canReplaceDraft = () =>
    !draft?.reflection ||
    isSaved ||
    window.confirm(
      "You have an unsaved reflection. Discard it and open another passage?",
    );
  const openReading = (
    passages: Passage[],
    source: JournalEntry["source"] = "manual",
  ) => {
    if (!canReplaceDraft()) return;
    const now = new Date().toISOString();
    setDraft({
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
      passages,
      reflection: "",
      source,
    });
    setSaveError("");
    setScreen("read");
  };
  const save = () => {
    if (!draft) return;
    const entry = { ...draft, updatedAt: new Date().toISOString() };
    if (persist(upsertEntry(journal, entry))) {
      setDraft(entry);
      setToast("Saved to your journal.");
    }
  };
  const choose = () => {
    setSaveError("");
    setScreen("choose");
  };
  const navigate = (to: Screen) => {
    setSaveError("");
    setScreen(to);
  };
  const openEntry = (entry: JournalEntry) => {
    if (!canReplaceDraft()) return;
    setDraft({ ...entry });
    setSaveError("");
    setScreen("read");
  };
  return (
    <div className="listening-app">
      <a className="b-skip" href="#b-main">
        Skip to content
      </a>
      <header className="b-header">
        <div className="b-header-inner">
          <a
            className="b-brand"
            href="/journal"
            onClick={(e) => {
              e.preventDefault();
              navigate("home");
            }}
            aria-label="Ayah listening journal home"
          >
            <span className="b-brand-icon">
              <AudioLines size={24} strokeWidth={1.5} />
            </span>
            <span>
              Ayah<span className="b-brand-dot">.</span>
              <small>THE LISTENING JOURNAL</small>
            </span>
          </a>
          <nav aria-label="Listening journal navigation">
            <button
              className={screen !== "journal" ? "b-active" : ""}
              aria-current={screen !== "journal" ? "page" : undefined}
              onClick={() => navigate("home")}
            >
              Find a passage
            </button>
            <button
              className={screen === "journal" ? "b-active" : ""}
              aria-current={screen === "journal" ? "page" : undefined}
              onClick={() => navigate("journal")}
            >
              <Bookmark size={15} />
              My journal
              {journal.entries.length > 0 && (
                <span className="b-journal-count">
                  {journal.entries.length}
                </span>
              )}
            </button>
          </nav>
          <button
            className="b-icon-button b-about-button"
            aria-label="About & privacy"
            onClick={() => setDialog("about")}
          >
            <Info size={20} />
          </button>
        </div>
      </header>
      <main className="b-main" id="b-main">
        {storageIssue && (
          <div className="b-alert" role="alert">
            {storageIssue}
            <button
              className="b-text-button"
              onClick={() => setDialog("about")}
            >
              Open About & privacy
            </button>
          </div>
        )}
        {!data ? (
          <div className="b-loading">
            {loadError ? (
              <>
                <BookOpen size={28} />
                <h1>Your reading resources couldn’t load.</h1>
                <p>Check your connection and try again.</p>
                <button
                  className="b-button"
                  onClick={() => setAttempt((a) => a + 1)}
                >
                  Try again
                </button>
              </>
            ) : (
              <>
                <LoaderCircle className="b-spin" size={25} />
                <p>Opening your space…</p>
              </>
            )}
          </div>
        ) : (
          <>
            {screen === "home" && (
              <>
                <section className="b-hero">
                  <div className="b-hero-copy">
                    <p className="b-eyebrow">
                      <span />A SMALL MOMENT. A DEEPER CONNECTION.
                    </p>
                    <h1>
                      You heard it.
                      <br />
                      Now take it <em>to heart.</em>
                    </h1>
                    <p className="b-lead">
                      Find the ayahs you’ve been listening to.
                      <br className="b-desktop-break" /> Read their meaning.
                      Keep what stays with you.
                    </p>
                    <div className="b-hero-actions">
                      <button
                        className="b-button"
                        onClick={() => setScreen("listen")}
                      >
                        <Mic size={18} />
                        Identify a recitation
                      </button>
                      <button className="b-button b-secondary" onClick={choose}>
                        Choose a passage <ArrowRight size={17} />
                      </button>
                    </div>
                    <p className="b-privacy-line">
                      <ShieldCheck size={14} />A quiet, private space. No
                      account needed.
                    </p>
                  </div>
                  <div className="b-featured-wrap">
                    <span className="b-floating-spark" aria-hidden="true">
                      ✧
                    </span>
                    <div className="b-featured-back" />
                    <article className="b-featured-card">
                      <span className="b-ribbon" aria-hidden="true" />
                      <div className="b-featured-top">
                        <span className="b-eyebrow">A PASSAGE TO SIT WITH</span>
                        <BookOpen size={18} strokeWidth={1.4} />
                      </div>
                      <p className="b-featured-arabic" lang="ar" dir="rtl">
                        {data.quran.ayah(94, 6)?.text_uthmani}
                      </p>
                      <p className="b-featured-translation">
                        “{data.translations.get(ayahKey(94, 6))}”
                      </p>
                      <p className="b-featured-reference">Ash-Sharh · 94:6</p>
                      <div className="b-featured-rule" />
                      <p className="b-featured-invitation">
                        A few words can stay with you
                        <br />
                        long after the recitation ends.
                      </p>
                      <button
                        className="b-text-button"
                        onClick={() => openReading([featured])}
                      >
                        Read this passage <ArrowRight size={16} />
                      </button>
                      <span className="b-featured-source">
                        Translation · {TRANSLATION.name}
                      </span>
                    </article>
                  </div>
                </section>
                <section className="b-how" aria-label="How it works">
                  <div>
                    <span className="b-step-icon">
                      <Headphones size={21} strokeWidth={1.5} />
                    </span>
                    <span className="b-step-number">01</span>
                    <h2>Find the passage</h2>
                    <p>
                      Let the app listen, or choose the surah and ayahs you
                      know.
                    </p>
                  </div>
                  <div>
                    <span className="b-step-icon">
                      <BookOpen size={21} strokeWidth={1.5} />
                    </span>
                    <span className="b-step-number">02</span>
                    <h2>Read its meaning</h2>
                    <p>
                      Take your time with the Arabic and a clearly sourced
                      translation.
                    </p>
                  </div>
                  <div>
                    <span className="b-step-icon">
                      <PenLine size={21} strokeWidth={1.5} />
                    </span>
                    <span className="b-step-number">03</span>
                    <h2>Keep a reflection</h2>
                    <p>
                      A thought, a question, a moment. Save it in your private
                      journal.
                    </p>
                  </div>
                </section>
                {draft?.reflection && !isSaved && (
                  <section className="b-resume">
                    <PenLine size={22} />
                    <div>
                      <h2>Your reflection is still here.</h2>
                      <p>
                        Pick up where you left off and save it when you’re
                        ready.
                      </p>
                    </div>
                    <button
                      className="b-text-button"
                      onClick={() => navigate("read")}
                    >
                      Continue <ArrowRight size={16} />
                    </button>
                  </section>
                )}
                {journal.entries.length ? (
                  <section className="b-recent">
                    <div className="b-section-heading">
                      <div>
                        <p className="b-eyebrow">MOMENTS YOU’VE KEPT</p>
                        <h2>Return to a reflection.</h2>
                      </div>
                      <button
                        className="b-text-button"
                        onClick={() => navigate("journal")}
                      >
                        View my journal <ArrowRight size={16} />
                      </button>
                    </div>
                    {journal.entries.slice(0, 2).map((e) => (
                      <button
                        className="b-recent-entry"
                        key={e.id}
                        onClick={() => openEntry(e)}
                      >
                        <Bookmark size={19} />
                        <span>
                          <strong>{entryLabel(data, e)}</strong>
                          <small>{dateLabel(e.createdAt)}</small>
                        </span>
                        <ChevronRight size={18} />
                      </button>
                    ))}
                  </section>
                ) : (
                  <section className="b-journal-invitation">
                    <span className="b-small-book">
                      <Bookmark size={22} strokeWidth={1.3} />
                    </span>
                    <div>
                      <h2>Some moments deserve a page.</h2>
                      <p>
                        Your journal begins with a passage that speaks to you.
                      </p>
                    </div>
                    <span className="b-invitation-flower" aria-hidden="true">
                      <Leaf size={37} strokeWidth={0.9} />
                    </span>
                  </section>
                )}
              </>
            )}
            {screen === "choose" && (
              <ChoosePassage
                data={data}
                value={picker}
                onChange={setPicker}
                onBack={() => navigate("home")}
                onRead={() => openReading([picker])}
              />
            )}
            {screen === "listen" && (
              <ListeningCapture
                quran={data.quran}
                onRead={(p) => openReading(p, "listening")}
                onChoose={choose}
                onBack={() => navigate("home")}
              />
            )}
            {screen === "read" && draft && (
              <Reader
                key={draft.id}
                data={data}
                entry={draft}
                saved={isSaved}
                exists={!!savedEntry}
                error={saveError}
                onChange={(reflection) => setDraft({ ...draft, reflection })}
                onSave={save}
                onBack={() => navigate(savedEntry ? "journal" : "home")}
                onJournal={() => navigate("journal")}
                onDelete={() => setDialog("delete")}
              />
            )}
            {screen === "journal" && (
              <JournalPage
                data={data}
                journal={journal}
                onOpen={openEntry}
                onChoose={choose}
                onExport={() => exportJournal(journal)}
              />
            )}
          </>
        )}
      </main>
      <footer className="b-footer">
        <span>
          <Leaf size={14} />
          Carry a little meaning with you.
        </span>
        <div>
          <a href="/memorize">
            Check my memorization <ArrowRight size={12} />
          </a>
          <a href="/revision">
            Revision companion <ExternalLink size={12} />
          </a>
          <button onClick={() => setDialog("about")}>About & privacy</button>
        </div>
      </footer>
      {toast && (
        <div className="b-toast" role="status">
          <Check size={17} />
          {toast}
          <button
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {dialog && (
        <Dialog
          title={
            dialog === "about"
              ? "A little about this space"
              : dialog === "delete"
                ? "Delete this journal entry?"
                : "Reset your listening journal?"
          }
          onClose={() => setDialog(null)}
        >
          {dialog === "about" ? (
            <>
              <p>
                This is a place to understand and reflect on Quran passages you
                hear. Your personal reflections are your own words, separate
                from the translation and tafsir.
              </p>
              <h3>Where the meaning comes from</h3>
              <p>
                Arabic text:{" "}
                <a href="https://tanzil.net" target="_blank" rel="noreferrer">
                  Tanzil Project
                </a>
                . English translation:{" "}
                <a href={TRANSLATION.source} target="_blank" rel="noreferrer">
                  {TRANSLATION.name}, {TRANSLATION.title}
                </a>
                . Its wording is preserved, including its older English style.
                Deeper-study links open Ibn Kathir’s abridged tafsir on
                Quran.com. This app does not generate interpretations.
              </p>
              <h3>Your privacy</h3>
              <p>
                Audio is processed on this device and is never saved or
                uploaded. Your journal stays in this browser. There is no
                account, tracking, or cloud sync. Clearing browser data removes
                your journal, so export a copy if you want to keep one.
              </p>
              <h3>About listening</h3>
              <p>
                The Tilawa preview engine recognises Hafs recitation. It can
                misidentify passages, especially through mosque speakers or in
                noisy rooms. Confirm the matches yourself. Keep this page open
                while listening; locking your phone may interrupt capture. The
                first setup needs internet to download the model and reference.
                The app is not a fully offline PWA.
              </p>
              <p className="b-small">
                <a href="/TILAWA-NOTICE.md" target="_blank">
                  Engine and model credits
                </a>{" "}
                ·{" "}
                <a href="/TANZIL-LICENSE.txt" target="_blank">
                  Quran text notice
                </a>{" "}
                ·{" "}
                <a href="/translations/NOTICE.md" target="_blank">
                  Translation source
                </a>
              </p>
              <div className="b-privacy-actions">
                <button
                  className="b-button b-secondary"
                  onClick={() => {
                    try {
                      exportJournal(
                        storageIssue
                          ? (localStorage.getItem(JOURNAL_KEY) ?? "")
                          : journal,
                      );
                    } catch {
                      setSaveError(
                        "Your browser could not access the stored journal.",
                      );
                    }
                  }}
                >
                  <ArrowDownToLine size={16} />
                  Export journal
                </button>
                <button
                  className="b-text-button b-danger"
                  onClick={() => setDialog("reset")}
                >
                  Reset this journal
                </button>
              </div>
              {saveError && (
                <p className="b-alert" role="alert">
                  {saveError}
                </p>
              )}
              <p className="b-small">
                Your revision companion and its progress are kept separately.
              </p>
            </>
          ) : (
            <>
              <p>
                {dialog === "delete"
                  ? "This removes the saved passage and its reflection from this browser. This cannot be undone."
                  : "This removes all listening journal entries in this browser. Export a copy first if you want to keep them. Your revision progress will stay as it is."}
              </p>
              <div className="b-dialog-actions">
                <button
                  className="b-button b-secondary"
                  onClick={() => setDialog(null)}
                >
                  Keep {dialog === "delete" ? "entry" : "journal"}
                </button>
                <button
                  className="b-button"
                  onClick={() => {
                    if (dialog === "delete" && draft) {
                      if (
                        persist({
                          version: 1,
                          entries: journal.entries.filter(
                            (e) => e.id !== draft.id,
                          ),
                        })
                      ) {
                        setDraft(undefined);
                        setScreen("journal");
                        setDialog(null);
                        setToast("Journal entry deleted.");
                      }
                    } else {
                      try {
                        localStorage.removeItem(JOURNAL_KEY);
                        setJournal(emptyJournal());
                        setStorageIssue(null);
                        setSaveError("");
                        setDraft(undefined);
                        setScreen("journal");
                        setDialog(null);
                      } catch {
                        setSaveError("Your browser did not allow the reset.");
                      }
                    }
                  }}
                >
                  Delete {dialog === "delete" ? "entry" : "journal"}
                </button>
              </div>
              {saveError && (
                <p className="b-alert" role="alert">
                  {saveError}
                </p>
              )}
            </>
          )}
        </Dialog>
      )}
    </div>
  );
}

function ChoosePassage({
  data,
  value,
  onChange,
  onRead,
  onBack,
}: {
  data: ReadingData;
  value: Passage;
  onChange: (v: Passage) => void;
  onRead: () => void;
  onBack: () => void;
}) {
  const valid = validRange(value);
  return (
    <section className="b-picker-page b-narrow">
      <button className="b-back" onClick={onBack}>
        <ArrowLeft size={16} />
        Back
      </button>
      <p className="b-eyebrow">START WITH WHAT YOU KNOW</p>
      <h1>Which passage did you hear?</h1>
      <p className="b-lead">
        Choose a surah and the ayahs you’d like to understand.
      </p>
      <form
        className="b-picker-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onRead();
        }}
      >
        <label htmlFor="b-surah">Surah</label>
        <select
          id="b-surah"
          value={value.surah}
          onChange={(e) => {
            const surah = Number(e.target.value);
            onChange({
              surah,
              fromAyah: 1,
              toAyah: Math.min(7, data.quran.surahs[surah - 1].count),
            });
          }}
        >
          {data.quran.surahs.map((s) => (
            <option key={s.number} value={s.number}>
              {s.number}. {s.name} — {s.arabic}
            </option>
          ))}
        </select>
        <div className="b-range-inputs">
          <div>
            <label htmlFor="b-from">From ayah</label>
            <input
              id="b-from"
              type="number"
              min={1}
              max={data.quran.surahs[value.surah - 1].count}
              value={value.fromAyah || ""}
              onChange={(e) =>
                onChange({ ...value, fromAyah: Number(e.target.value) })
              }
            />
          </div>
          <span aria-hidden="true">—</span>
          <div>
            <label htmlFor="b-to">To ayah</label>
            <input
              id="b-to"
              type="number"
              min={value.fromAyah || 1}
              max={data.quran.surahs[value.surah - 1].count}
              value={value.toAyah || ""}
              onChange={(e) =>
                onChange({ ...value, toAyah: Number(e.target.value) })
              }
            />
          </div>
        </div>
        <p
          className={`b-picker-hint ${!valid ? "b-field-error" : ""}`}
          role={!valid ? "alert" : undefined}
        >
          {valid
            ? `${value.toAyah - value.fromAyah + 1} ${value.toAyah - value.fromAyah + 1 === 1 ? "ayah" : "ayahs"} · Arabic & English translation`
            : `Choose a range between 1 and ${data.quran.surahs[value.surah - 1].count}, with the ending ayah at or after the starting ayah.`}
        </p>
        <button type="submit" className="b-button" disabled={!valid}>
          Read this passage <ArrowRight size={17} />
        </button>
      </form>
      <p className="b-picker-footnote">
        Just exploring?{" "}
        <button className="b-text-button" onClick={() => onChange(featured)}>
          Try Ash-Sharh, ayahs 5–6.
        </button>
      </p>
    </section>
  );
}

function Reader({
  data,
  entry,
  saved,
  exists,
  error,
  onChange,
  onSave,
  onBack,
  onJournal,
  onDelete,
}: {
  data: ReadingData;
  entry: JournalEntry;
  saved: boolean;
  exists: boolean;
  error: string;
  onChange: (s: string) => void;
  onSave: () => void;
  onBack: () => void;
  onJournal: () => void;
  onDelete: () => void;
}) {
  const [page, setPage] = useState(0);
  const [showArabic, setShowArabic] = useState(true);
  const rows = passageRows(data, entry.passages);
  const pages = Math.ceil(rows.length / 10);
  const visible = rows.slice(page * 10, (page + 1) * 10);
  const readingTop = useRef<HTMLDivElement>(null);
  const changePage = (next: number) => {
    setPage(next);
    readingTop.current?.scrollIntoView({ behavior: "instant", block: "start" });
  };
  return (
    <section className="b-reader-page">
      <button className="b-back" onClick={onBack}>
        <ArrowLeft size={16} />
        {exists ? "My journal" : "Back to start"}
      </button>
      <div className="b-reading-title">
        <div>
          <p className="b-eyebrow">
            {exists
              ? dateLabel(entry.createdAt).toUpperCase()
              : "TAKE A MOMENT WITH THE MEANING"}
          </p>
          <h1>
            {entry.passages.length === 1
              ? data.quran.surahs[entry.passages[0].surah - 1].name
              : "The passages you heard"}
          </h1>
          <p className="b-lead">
            {entry.passages.length === 1
              ? `Surah ${entry.passages[0].surah} · ${entry.passages[0].fromAyah === entry.passages[0].toAyah ? "Ayah" : "Ayahs"} ${entry.passages[0].fromAyah}${entry.passages[0].toAyah !== entry.passages[0].fromAyah ? `–${entry.passages[0].toAyah}` : ""}`
              : `${entry.passages.length} passages · ${rows.length} ayahs`}
          </p>
        </div>
        <span className="b-source-pill">
          <BookOpen size={14} />
          English · {TRANSLATION.name}
        </span>
      </div>
      <div className="b-reading-layout">
        <div className="b-verses-card" ref={readingTop}>
          <div className="b-verses-toolbar">
            <span>
              {rows.length} {rows.length === 1 ? "ayah" : "ayahs"} to sit with
            </span>
            <button
              className="b-text-button"
              onClick={() => setShowArabic((v) => !v)}
            >
              {showArabic ? "Hide Arabic" : "Show Arabic"}
            </button>
          </div>
          {visible.map((row) => (
            <article className="b-verse" key={row.key}>
              <span className="b-verse-reference">
                {entry.passages.length > 1 &&
                  `${data.quran.surahs[row.surah - 1].name} · `}
                {row.surah}:{row.ayah}
              </span>
              {showArabic && (
                <p className="b-verse-arabic" lang="ar" dir="rtl">
                  {row.text_uthmani}
                </p>
              )}
              <p className="b-verse-translation">{row.translation}</p>
              <a
                className="b-tafsir-link"
                href={`https://quran.com/en/${row.surah}:${row.ayah}/tafsirs/en-tafisr-ibn-kathir`}
                target="_blank"
                rel="noreferrer"
              >
                Read Ibn Kathir’s tafsir <ExternalLink size={12} />
              </a>
            </article>
          ))}
          {pages > 1 && (
            <div className="b-pagination">
              <button
                className="b-icon-button"
                aria-label="Previous ayahs"
                disabled={page === 0}
                onClick={() => changePage(page - 1)}
              >
                <ChevronLeft size={18} />
              </button>
              <span>
                Ayahs {page * 10 + 1}–{Math.min((page + 1) * 10, rows.length)}{" "}
                of {rows.length}
              </span>
              <button
                className="b-icon-button"
                aria-label="Next ayahs"
                disabled={page === pages - 1}
                onClick={() => changePage(page + 1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          )}
          <div className="b-text-sources">
            Arabic:{" "}
            <a href="https://tanzil.net" target="_blank" rel="noreferrer">
              Tanzil
            </a>{" "}
            · Translation:{" "}
            <a href={TRANSLATION.source} target="_blank" rel="noreferrer">
              {TRANSLATION.name}
            </a>
            <p>
              A translation conveys meaning; it is not the Arabic Quran itself.
            </p>
          </div>
        </div>
        <aside className="b-reflection-card">
          <span className="b-reflection-icon">
            <PenLine size={23} strokeWidth={1.4} />
          </span>
          <p className="b-eyebrow">YOUR OWN WORDS</p>
          <h2>What stayed with you?</h2>
          <p>There’s no perfect answer. Just a little space to reflect.</p>
          <label htmlFor="b-reflection">
            Your reflection <span>(optional)</span>
          </label>
          <textarea
            id="b-reflection"
            maxLength={10000}
            rows={7}
            placeholder="A thought, a question, or something you want to return to…"
            value={entry.reflection}
            onChange={(e) => onChange(e.target.value)}
          />
          <p className="b-reflection-help">
            This is your personal reflection, not tafsir.
          </p>
          {error && (
            <p className="b-alert" role="alert">
              {error}
            </p>
          )}
          <button
            className={`b-button ${saved ? "b-saved" : ""}`}
            disabled={saved}
            onClick={onSave}
          >
            {saved ? <Check size={17} /> : <Bookmark size={17} />}
            {saved
              ? "Saved to my journal"
              : exists
                ? "Save changes"
                : "Save to my journal"}
          </button>
          <p className="b-small b-device-note">
            <ShieldCheck size={13} />
            Only on this device. Only for you.
          </p>
          {saved && (
            <button
              className="b-text-button b-journal-next"
              onClick={onJournal}
            >
              Go to my journal <ArrowRight size={15} />
            </button>
          )}
          {exists && (
            <button className="b-text-button b-delete-entry" onClick={onDelete}>
              <Trash2 size={13} />
              Delete entry
            </button>
          )}
        </aside>
      </div>
    </section>
  );
}

function JournalPage({
  data,
  journal,
  onOpen,
  onChoose,
  onExport,
}: {
  data: ReadingData;
  journal: Journal;
  onOpen: (e: JournalEntry) => void;
  onChoose: () => void;
  onExport: () => void;
}) {
  const [query, setQuery] = useState("");
  const entries = journal.entries
    .filter((e) =>
      `${entryLabel(data, e)} ${e.reflection} ${e.passages.map((p) => data.quran.surahs[p.surah - 1].arabic).join(" ")}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <section className="b-journal-page">
      <div className="b-section-heading">
        <div>
          <p className="b-eyebrow">A COLLECTION OF SMALL MOMENTS</p>
          <h1>My journal</h1>
          <p className="b-lead">
            The passages you’ve kept. The thoughts they left with you.
          </p>
        </div>
        {journal.entries.length > 0 && (
          <button className="b-button b-secondary" onClick={onExport}>
            <ArrowDownToLine size={15} />
            Export journal
          </button>
        )}
      </div>
      {journal.entries.length > 0 ? (
        <>
          <div className="b-journal-tools">
            <label className="b-search">
              <Search size={17} />
              <span className="b-sr-only">Search journal</span>
              <input
                type="search"
                placeholder="Search a surah or reflection…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <button className="b-text-button" onClick={onChoose}>
              Add a passage <ArrowRight size={16} />
            </button>
          </div>
          {entries.length ? (
            <div className="b-journal-entries">
              {entries.map((e) => (
                <button
                  key={e.id}
                  className="b-journal-entry"
                  onClick={() => onOpen(e)}
                >
                  <span className="b-entry-icon">
                    <Bookmark size={20} strokeWidth={1.4} />
                  </span>
                  <span className="b-entry-body">
                    <span className="b-entry-date">
                      {dateLabel(e.createdAt)}
                    </span>
                    <strong>{entryLabel(data, e)}</strong>
                    <span
                      className={`b-entry-reflection ${!e.reflection ? "b-no-note" : ""}`}
                    >
                      {e.reflection ||
                        "A passage kept for a quieter moment. Add a reflection whenever you’re ready."}
                    </span>
                  </span>
                  <ChevronRight size={19} />
                </button>
              ))}
            </div>
          ) : (
            <div className="b-empty">
              <Search size={28} />
              <h2>No entries match that search.</h2>
              <button className="b-text-button" onClick={() => setQuery("")}>
                Clear search
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="b-empty b-empty-journal">
          <span className="b-empty-book">
            <BookOpen size={43} strokeWidth={1.1} />
            <PenLine size={22} />
          </span>
          <h2>Your first page is waiting.</h2>
          <p>
            You don’t need something profound to say.
            <br />
            Start with a passage you want to keep close.
          </p>
          <button className="b-button" onClick={onChoose}>
            Choose a passage <ArrowRight size={17} />
          </button>
        </div>
      )}
      <p className="b-journal-privacy">
        <ShieldCheck size={14} />
        Your journal is stored in this browser. Export a copy to keep a backup.
      </p>
    </section>
  );
}

function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    ref.current?.showModal();
    return () => previous?.focus();
  }, []);
  return (
    <dialog
      ref={ref}
      className="b-dialog"
      onCancel={onClose}
      onClick={(e) => {
        if (e.currentTarget === e.target) onClose();
      }}
    >
      <div className="b-dialog-inner">
        <div className="b-dialog-heading">
          <h2>{title}</h2>
          <button
            className="b-icon-button"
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
