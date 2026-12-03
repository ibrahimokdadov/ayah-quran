import type { Passage } from "./quran";
import surahCounts from "./surah-counts.json";

export type Decision = "confirmed" | "corrected" | "misheard";
export interface Finding {
  id: string;
  surah: number;
  ayah: number;
  word: number;
  kind: string;
  resolved?: boolean;
  decision?: Decision;
}
export interface Recitation {
  id: string;
  passage: Passage;
  at: string;
  seconds: number;
  source: "microphone" | "self-check";
  findings: Finding[];
  tracked: boolean;
}
export interface Difficulty {
  id: string;
  surah: number;
  ayah: number;
  word: number;
  kind: string;
  occurrences: number;
  successes: number;
  due: string;
  lastSeen: string;
}
export interface Recall {
  id: string;
  difficultyId: string;
  at: string;
  recalled: boolean;
}
export interface Progress {
  version: 1;
  sessions: Recitation[];
  difficulties: Difficulty[];
  recalls: Recall[];
  lastPassage: Passage;
}
export const STORAGE_KEY = "tilawa-companion.v1";
export const emptyProgress = (): Progress => ({
  version: 1,
  sessions: [],
  difficulties: [],
  recalls: [],
  lastPassage: { surah: 1, fromAyah: 1, toAyah: 7 },
});

export function localDay(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function afterDays(days: number, date = new Date()): string {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return localDay(next);
}
export function difficultyKey(
  f: Pick<Finding, "surah" | "ayah" | "word" | "kind">,
): string {
  return `${f.surah}:${f.ayah}:${f.word}:${f.kind}`;
}
export function saveRecitation(
  progress: Progress,
  session: Recitation,
): Progress {
  if (progress.sessions.some((s) => s.id === session.id)) return progress;
  const difficulties = progress.difficulties.map((d) => ({ ...d }));
  const seen = new Set<string>();
  for (const f of session.findings.filter((f) => f.decision === "confirmed")) {
    const id = difficultyKey(f);
    if (seen.has(id)) continue;
    seen.add(id);
    const existing = difficulties.find((d) => d.id === id);
    if (existing) {
      existing.occurrences++;
      existing.successes = 0;
      existing.due = localDay(new Date(session.at));
      existing.lastSeen = session.at;
    } else
      difficulties.push({
        id,
        surah: f.surah,
        ayah: f.ayah,
        word: f.word,
        kind: f.kind,
        occurrences: 1,
        successes: 0,
        due: localDay(new Date(session.at)),
        lastSeen: session.at,
      });
  }
  return {
    ...progress,
    sessions: [...progress.sessions, session],
    difficulties,
    lastPassage: session.passage,
  };
}
export function recordRecall(
  progress: Progress,
  id: string,
  recalled: boolean,
  now = new Date(),
): Progress {
  if (!progress.difficulties.some((d) => d.id === id)) return progress;
  return {
    ...progress,
    recalls: [
      ...progress.recalls,
      {
        id: crypto.randomUUID(),
        difficultyId: id,
        recalled,
        at: now.toISOString(),
      },
    ],
    difficulties: progress.difficulties.map((d) => {
      if (d.id !== id) return d;
      const successes = recalled ? d.successes + 1 : 0;
      const interval = recalled
        ? [1, 3, 7, 14, 30][Math.min(successes - 1, 4)]
        : 1;
      return { ...d, successes, due: afterDays(interval, now) };
    }),
  };
}
export function dueDifficulties(
  progress: Progress,
  now = new Date(),
): Difficulty[] {
  return progress.difficulties
    .filter((d) => d.due <= localDay(now))
    .sort(
      (a, b) => a.due.localeCompare(b.due) || b.occurrences - a.occurrences,
    );
}
export function contextPassage(
  d: Pick<Difficulty, "surah" | "ayah">,
  count: number,
): Passage {
  return {
    surah: d.surah,
    fromAyah: Math.max(1, d.ayah - 1),
    toAyah: Math.min(count, d.ayah + 1),
  };
}
export function readProgress(): { progress: Progress; warning: string | null } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { progress: emptyProgress(), warning: null };
    const p = JSON.parse(raw);
    const location = (s: number, a: number) =>
      Number.isInteger(s) &&
      Number.isInteger(a) &&
      a >= 1 &&
      a <= (surahCounts[s - 1] ?? 0);
    const passage = (v: Passage) =>
      v &&
      location(v.surah, v.fromAyah) &&
      location(v.surah, v.toAyah) &&
      v.fromAyah <= v.toAyah;
    const date = (v: string) =>
      typeof v === "string" && Number.isFinite(Date.parse(v));
    const natural = (n: number) => Number.isInteger(n) && n >= 0;
    const finding = (f: Finding) =>
      f &&
      typeof f.id === "string" &&
      location(f.surah, f.ayah) &&
      natural(f.word) &&
      f.word > 0 &&
      typeof f.kind === "string" &&
      [undefined, "confirmed", "corrected", "misheard"].includes(f.decision);
    if (
      p.version !== 1 ||
      !Array.isArray(p.sessions) ||
      !Array.isArray(p.difficulties) ||
      !Array.isArray(p.recalls) ||
      !passage(p.lastPassage) ||
      p.sessions.some(
        (s: Recitation) =>
          !s ||
          typeof s.id !== "string" ||
          !passage(s.passage) ||
          !Array.isArray(s.findings) ||
          !date(s.at) ||
          !natural(s.seconds) ||
          !["microphone", "self-check"].includes(s.source) ||
          s.findings.some((f) => !finding(f)),
      ) ||
      p.difficulties.some(
        (d: Difficulty) =>
          !finding(d) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(d.due) ||
          !date(d.due) ||
          !date(d.lastSeen) ||
          !natural(d.occurrences) ||
          !natural(d.successes),
      ) ||
      p.recalls.some(
        (r: Recall) =>
          !r ||
          typeof r.id !== "string" ||
          typeof r.difficultyId !== "string" ||
          typeof r.recalled !== "boolean" ||
          !date(r.at),
      )
    ) {
      throw new Error("Invalid saved data");
    }
    return { progress: p, warning: null };
  } catch {
    return {
      progress: emptyProgress(),
      warning:
        "Saved progress could not be read. Your previous data has been left untouched. Export or reset it in Settings before saving new sessions.",
    };
  }
}
