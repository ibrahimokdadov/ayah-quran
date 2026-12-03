import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { refKey, type RecallSnapshot, type RecallWord } from "./recall";

export function wordConcern(word: RecallWord, snapshot: RecallSnapshot) {
  const live = snapshot.liveFeedback;
  if (live && refKey(live.location) === refKey(word)) return live.kind;
  const issue = snapshot.issues.find(
    (i) =>
      i.recoveredAtMs === undefined &&
      i.verdict !== "misheard" &&
      i.verdict !== "corrected" &&
      i.event.state !== "resolved" &&
      (refKey(i.event.location) === refKey(word) ||
        i.skippedAyahs?.includes(word.ayah)),
  );
  if (!issue) return undefined;
  return issue.skippedAyahs?.includes(word.ayah) ||
    issue.event.errorClass === "omitted_word"
    ? "omitted"
    : "uncertain";
}

/** Paginate at ayah boundaries, keeping long selections readable without exposing text. */
function bookPages(snapshot: RecallSnapshot) {
  const pages: RecallWord[][][] = [];
  let page: RecallWord[][] = [];
  let size = 0;
  for (
    let ayah = snapshot.passage.fromAyah;
    ayah <= snapshot.passage.toAyah;
    ayah++
  ) {
    const words = snapshot.words.filter((w) => w.ayah === ayah);
    if (page.length && (size + words.length > 85 || page.length >= 8)) {
      pages.push(page);
      page = [];
      size = 0;
    }
    page.push(words);
    size += words.length;
  }
  if (page.length) pages.push(page);
  return pages;
}

export default function RecitationBook({
  snapshot,
  ayah,
  revealed,
  concerns,
  onReveal,
}: {
  snapshot: RecallSnapshot;
  ayah: number;
  revealed: ReadonlySet<string>;
  onReveal: (words: RecallWord[]) => void;
  concerns: ReadonlyMap<string, "omitted" | "uncertain" | "mismatch">;
}) {
  const pages = bookPages(snapshot);
  const followingPage = Math.max(
    0,
    pages.findIndex((p) => p.some((a) => a[0]?.ayah === ayah)),
  );
  const [browsingPage, setBrowsingPage] = useState<number>();
  const [openPage, setOpenPage] = useState<number>();
  const current = useRef<HTMLSpanElement>(null);
  const visiblePage = browsingPage ?? followingPage;
  useEffect(() => setOpenPage(undefined), [visiblePage]);
  // A verse change follows the reader again, while page browsing never changes their score.
  useEffect(() => setBrowsingPage(undefined), [ayah]);
  useEffect(() => {
    const bounds = current.current?.getBoundingClientRect();
    if (bounds && (bounds.top < 0 || bounds.bottom > window.innerHeight - 130))
      current.current?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [ayah, visiblePage]);

  return (
    <div className="m-book-wrap">
      <div
        className="m-book"
        dir="rtl"
        lang="ar"
        aria-label="Your recitation page"
      >
        <div className="m-book-heading" lang="en" dir="ltr">
          <button
            type="button"
            className="m-text-button"
            onClick={() => {
              if (openPage === visiblePage) setOpenPage(undefined);
              else {
                onReveal(pages[visiblePage].flat());
                setOpenPage(visiblePage);
              }
            }}
          >
            {openPage === visiblePage ? "Hide text" : "Reveal text"}
          </button>
          <span>
            Ayahs {pages[visiblePage][0][0].ayah}–
            {pages[visiblePage].at(-1)![0].ayah}
          </span>
        </div>
        <div className="m-book-text">
          {pages[visiblePage].map((words) => (
            <span
              key={words[0].ayah}
              ref={words[0].ayah === ayah ? current : undefined}
              className="m-book-ayah"
              data-ayah={words[0].ayah}
              data-current={words[0].ayah === ayah}
            >
              {words.map((word) => {
                const read = revealed.has(refKey(word));
                const concern = read
                  ? undefined
                  : (concerns.get(refKey(word)) ?? wordConcern(word, snapshot));
                const hint = word.hinted && !word.pageHint;
                const visible = read || hint || openPage === visiblePage;
                const label = read
                  ? "Recognised"
                  : concern === "omitted"
                    ? "Possibly missed"
                    : concern
                      ? "Needs another try"
                      : visible
                        ? "Hint shown"
                        : "Unread";
                return (
                  <span
                    key={refKey(word)}
                    className={`m-rw ${visible ? (read ? "m-rw-heard" : concern && !hint ? "m-rw-reference" : "m-rw-hinted") : "m-rw-hidden"}${concern ? " m-rw-concern" : ""}`}
                    data-word={refKey(word)}
                    data-concern={concern}
                    title={`${label} · ayah ${word.ayah}, word ${word.word}`}
                  >
                    {visible ? (
                      word.text
                    ) : (
                      <span
                        className="m-blank"
                        role="img"
                        lang="en"
                        aria-label={`${label} word ${word.word}`}
                      >
                        {" "}
                      </span>
                    )}
                  </span>
                );
              })}
              <span
                className={`m-ayah-seal${words[0].ayah === ayah ? " m-ayah-seal-current" : ""}`}
                aria-label={`End of ayah ${words[0].ayah}`}
              >
                {words[0].ayah.toLocaleString("ar")}
              </span>{" "}
            </span>
          ))}
        </div>
      </div>
      <div className="m-book-legend" aria-label="Word colours">
        <span>
          <i className="m-legend-read" />
          Recognised
        </span>
        <span>
          <i className="m-legend-unread" />
          Unread
        </span>
        <span>
          <i className="m-legend-concern" />
          Try again
        </span>
      </div>
      {pages.length > 1 && (
        <nav className="m-book-pages" aria-label="Recitation pages">
          <button
            className="m-text-button"
            disabled={visiblePage === 0}
            onClick={() => setBrowsingPage(visiblePage - 1)}
          >
            <ArrowLeft size={16} /> Previous page
          </button>
          <span>
            {visiblePage + 1} / {pages.length}
          </span>
          <button
            className="m-text-button"
            disabled={visiblePage === pages.length - 1}
            onClick={() => setBrowsingPage(visiblePage + 1)}
          >
            Next page <ArrowRight size={16} />
          </button>
        </nav>
      )}
      {visiblePage !== followingPage && (
        <button
          className="m-text-button"
          onClick={() => setBrowsingPage(undefined)}
        >
          Follow recitation
        </button>
      )}
    </div>
  );
}
