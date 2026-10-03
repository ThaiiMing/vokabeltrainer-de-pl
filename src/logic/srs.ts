import type { Progress } from './types';

/** Tage bis zur nächsten Abfrage je Leitner-Fach (Index = Fach). */
export const BOX_INTERVALS = [0, 1, 2, 4, 8, 16];
export const MAX_BOX = 5;
/** Ab so vielen Fehlern (und mehr Fehlern als Treffern) gilt ein Wort automatisch als schwierig. */
export const AUTO_DIFFICULT_WRONG = 3;

/** Lokales Datum als 'YYYY-MM-DD'. */
export function today(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return today(new Date(y, m - 1, d + n));
}

export function newProgress(wordId: string, day: string): Progress {
  return { wordId, box: 1, due: day, correct: 0, wrong: 0, difficult: false, autoDifficult: false, lastSeen: '' };
}

/**
 * Wertet eine Antwort aus. Rein funktional: für "Wertung umdrehen" einfach
 * applyResult(vorher, !richtig) auf den gespeicherten Vorher-Stand anwenden.
 */
export function applyResult(prev: Progress, correct: boolean, day: string): Progress {
  const p = { ...prev, lastSeen: day };
  if (correct) {
    p.correct++;
    p.box = Math.min(MAX_BOX, p.box + 1);
    p.due = addDays(day, BOX_INTERVALS[p.box]);
    if (p.box >= 4) p.autoDifficult = false;
  } else {
    p.wrong++;
    p.box = 1;
    p.due = day;
    if (p.wrong >= AUTO_DIFFICULT_WRONG && p.wrong > p.correct) p.autoDifficult = true;
  }
  return p;
}

export const isDifficult = (p?: Progress) => !!p && (p.difficult || p.autoDifficult);
export const isDue = (p: Progress | undefined, day: string) => !!p && p.lastSeen !== '' && p.due <= day;
export const isNew = (p?: Progress) => !p || p.lastSeen === '';
/** Als "gelernt" gilt ein Wort ab Fach 3. */
export const isLearned = (p?: Progress) => !!p && p.box >= 3;

/** Manuelle Markierung umschalten; beim Entfernen wird auch die automatische Markierung gelöscht. */
export function toggleDifficult(prev: Progress): Progress {
  const on = !isDifficult(prev);
  return { ...prev, difficult: on, autoDifficult: on ? prev.autoDifficult : false };
}
