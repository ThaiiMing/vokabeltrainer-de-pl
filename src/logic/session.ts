import { cleanUserAnswer, normalize } from './answer';
import { isDifficult, isDue, isNew } from './srs';
import type { Correction, Direction, Lang, Progress, Word } from './types';

export type Rng = () => number;

export interface Card {
  word: Word;
  /** Sprache, die gezeigt wird. */
  ask: Lang;
  /** Sprache, in der geantwortet wird. */
  answer: Lang;
}

export function pickDirection(direction: Direction, rng: Rng): { ask: Lang; answer: Lang } {
  const deFirst = direction === 'de-pl' || (direction === 'mixed' && rng() < 0.5);
  return deFirst ? { ask: 'de', answer: 'pl' } : { ask: 'pl', answer: 'de' };
}

export function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Alle Buchstaben-Kategorien eines Moduls, alphabetisch, mit Wortanzahl. */
export function categories(words: Word[]): { letter: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const w of words) counts.set(w.letter, (counts.get(w.letter) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([letter, count]) => ({ letter, count }));
}

export interface LearnFilter {
  letters?: string[];
  onlyDifficult?: boolean;
  onlyDue?: boolean;
}

export function filterWords(words: Word[], progress: Record<string, Progress>, f: LearnFilter, day: string): Word[] {
  return words.filter(
    (w) =>
      (!f.letters?.length || f.letters.includes(w.letter)) &&
      (!f.onlyDifficult || isDifficult(progress[w.id])) &&
      (!f.onlyDue || isDue(progress[w.id], day)),
  );
}

/**
 * Wählt die Karten für eine Lernrunde: zuerst fällige, dann neue, dann der Rest.
 * Schwierige Wörter bekommen dreifaches Gewicht und werden bevorzugt gezogen.
 */
export function buildLearnQueue(
  words: Word[],
  progress: Record<string, Progress>,
  size: number,
  direction: Direction,
  day: string,
  rng: Rng,
): Card[] {
  const priority = (w: Word) => {
    const p = progress[w.id];
    const base = isDue(p, day) ? 0 : isNew(p) ? 1 : 2;
    // Zufallsschlüssel; schwierige Wörter erhalten 3 Lose → im Mittel weiter vorne
    const r = isDifficult(p) ? Math.min(rng(), rng(), rng()) : rng();
    return base + r;
  };
  return words
    .map((w) => ({ w, k: priority(w) }))
    .sort((a, b) => a.k - b.k)
    .slice(0, size)
    .map(({ w }) => ({ word: w, ...pickDirection(direction, rng) }));
}

/** Falsch beantwortete Karte nach `gap` weiteren Karten erneut einreihen (gleiche Runde). */
export function requeue(queue: Card[], index: number, gap = 3): Card[] {
  const q = [...queue];
  q.splice(Math.min(q.length, index + 1 + gap), 0, queue[index]);
  return q;
}

/** Test: alle Wörter der Auswahl in zufälliger Reihenfolge, nur schriftlich. */
export function buildTest(words: Word[], direction: Direction, rng: Rng, limit?: number): Card[] {
  return shuffle(words, rng)
    .slice(0, limit ?? words.length)
    .map((w) => ({ word: w, ...pickDirection(direction, rng) }));
}

export const scorePercent = (correct: number, total: number) => (total ? Math.round((correct / total) * 100) : 0);

// ---------- Korrekturen von Fehlbewertungen ----------

export const emptyCorrection = (wordId: string): Correction => ({ wordId, addDe: [], addPl: [], blockDe: [], blockPl: [] });

type CorrectionList = 'addDe' | 'addPl' | 'blockDe' | 'blockPl';
const without = (list: string[], value: string) => list.filter((x) => normalize(x) !== normalize(value));
const fields = (lang: Lang): [CorrectionList, CorrectionList] => (lang === 'de' ? ['addDe', 'blockDe'] : ['addPl', 'blockPl']);

/** "Meine Antwort war richtig": Antwort künftig akzeptieren (und ggf. Sperre aufheben). */
export function acceptUserAnswer(c: Correction, lang: Lang, answer: string): Correction {
  const a = cleanUserAnswer(answer);
  if (!a) return c;
  const [add, block] = fields(lang);
  return { ...c, [add]: [...without(c[add], a), a], [block]: without(c[block], a) };
}

/** "War doch falsch": genau diese Eingabe für dieses Wort sperren (gilt künftig immer als falsch). */
export function blockAnswer(c: Correction, lang: Lang, answer: string): Correction {
  const a = cleanUserAnswer(answer);
  if (!a) return c;
  const [add, block] = fields(lang);
  return { ...c, [add]: without(c[add], a), [block]: [...without(c[block], a), a] };
}

/** Eine Korrektur wieder zurücknehmen. */
export function removeFromCorrection(c: Correction, field: CorrectionList, value: string): Correction {
  return { ...c, [field]: without(c[field], value) };
}

export const isEmptyCorrection = (c: Correction) =>
  !c.addDe.length && !c.addPl.length && !c.blockDe.length && !c.blockPl.length;
