import { useRef, useState } from "react";
import { Check, Search, X } from "lucide-react";
import type { Surah } from "../lib/quran";

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .replace(/ٱ/g, "ا")
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/[^\p{L}\p{N}]/gu, "")
    .replace(/([aeiou])\1+/g, "$1");
export default function SurahPicker({
  surahs,
  value,
  recent,
  onPick,
}: {
  surahs: Surah[];
  value: number;
  recent: number[];
  onPick: (s: Surah) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const current = surahs[value - 1];
  const term = fold(query);
  const matches = surahs.filter((s) =>
    /^\d+$/.test(term)
      ? String(s.number) === term
      : fold(s.name).includes(term) || fold(s.arabic).includes(term),
  );
  const quick = [...new Set(recent)]
    .filter((n) => n !== value && surahs[n - 1])
    .slice(0, 3);
  const picks = quick.length
    ? quick
    : [1, 112, 113, 114].filter((n) => n !== value).slice(0, 3);
  function select(s: Surah) {
    if (s.number !== value) onPick(s);
    dialog.current?.close();
  }
  return (
    <div className="surah-picker">
      <button
        className="surah-cover"
        aria-label={`Choose a surah. Current: ${current.name}, ${current.arabic}`}
        aria-haspopup="dialog"
        onClick={() => {
          setQuery("");
          dialog.current?.showModal();
          input.current?.focus();
        }}
      >
        <span className="surah-num">{current.number}</span>
        <span className="surah-title" key={current.number}>
          <span className="surah-names"><strong>{current.name}</strong><span lang="ar" dir="rtl">{current.arabic}</span></span>
          <small>{current.count} ayahs</small>
        </span>
        <span className="surah-change">
          <Search size={16} />
          Change
        </span>
      </button>
      <div className="surah-quick">
        <small>{quick.length ? "Recent" : "Quick picks"}</small>
        {picks.map((n) => (
          <button key={n} onClick={() => select(surahs[n - 1])}>
            {surahs[n - 1].name}
          </button>
        ))}
      </div>
      <dialog
        className="surah-library"
        ref={dialog}
        aria-labelledby="surah-library-title"
      >
        <header>
          <h2 id="surah-library-title">Choose a surah</h2>
          <button
            aria-label="Close surah picker"
            onClick={() => dialog.current?.close()}
          >
            <X size={20} />
          </button>
        </header>
        <label className="surah-search">
          <Search size={18} />
          <input
            ref={input}
            type="search"
            aria-label="Search surahs"
            placeholder="Name in English, Arabic, or number"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="surah-results">
          {matches.map((s) => (
            <button
              key={s.number}
              data-surah={s.number}
              onClick={() => select(s)}
            >
              <small>{s.number}</small>
              <span>
                {s.name}
                {s.number === value && (
                  <Check aria-label="Selected" size={14} />
                )}
              </span>
              <span dir="rtl" lang="ar">
                {s.arabic}
              </span>
            </button>
          ))}
          {!matches.length && (
            <p role="status">
              No matching surah. Try its number or another spelling.
            </p>
          )}
        </div>
      </dialog>
    </div>
  );
}
