import type { Passage } from "../lib/quran";
import { validRange } from "./data";

export const JOURNAL_KEY = "tilawa-listening-journal.v1";
export interface JournalEntry {
  id: string;
  createdAt: string;
  updatedAt: string;
  passages: Passage[];
  reflection: string;
  source: "manual" | "listening";
}
export interface Journal {
  version: 1;
  entries: JournalEntry[];
}
export const emptyJournal = (): Journal => ({ version: 1, entries: [] });
const date = (s: unknown) =>
  typeof s === "string" && Number.isFinite(Date.parse(s));
export function validJournal(value: unknown): value is Journal {
  if (!value || typeof value !== "object") return false;
  const j = value as Journal;
  return (
    j.version === 1 &&
    Array.isArray(j.entries) &&
    j.entries.every(
      (e) =>
        e &&
        typeof e.id === "string" &&
        date(e.createdAt) &&
        date(e.updatedAt) &&
        Array.isArray(e.passages) &&
        e.passages.length > 0 &&
        e.passages.every(validRange) &&
        typeof e.reflection === "string" &&
        e.reflection.length <= 10000 &&
        ["manual", "listening"].includes(e.source),
    ) &&
    new Set(j.entries.map((e) => e.id)).size === j.entries.length
  );
}
export function readJournal(): { journal: Journal; issue: string | null } {
  try {
    const raw = localStorage.getItem(JOURNAL_KEY);
    if (!raw) return { journal: emptyJournal(), issue: null };
    const value: unknown = JSON.parse(raw);
    if (!validJournal(value)) throw new Error("Invalid journal");
    return { journal: value, issue: null };
  } catch {
    return {
      journal: emptyJournal(),
      issue:
        "Your saved journal could not be opened. It has been left untouched. Open “About & privacy” to export the stored data or reset this journal.",
    };
  }
}
export function upsertEntry(journal: Journal, entry: JournalEntry): Journal {
  const next: Journal = {
    version: 1,
    entries: [entry, ...journal.entries.filter((e) => e.id !== entry.id)],
  };
  if (!validJournal(next))
    throw new Error("This journal entry could not be saved.");
  return next;
}
export function exportJournal(value: Journal | string): void {
  const contents =
    typeof value === "string" ? value : JSON.stringify(value, null, 2);
  const url = URL.createObjectURL(
    new Blob([contents], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `ayah-journal-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
