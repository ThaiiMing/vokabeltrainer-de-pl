import type { Correction, Lang, Word } from './types';

export type Verdict = 'correct' | 'almost' | 'wrong';
export type Hint = 'article-missing' | 'wrong-article' | 'eszett' | 'diacritics' | 'typo' | 'sich-missing';

export interface CheckOptions {
  mode: 'learn' | 'test';
  articleRequired: boolean;
  diacriticsLenientInTest: boolean;
  correction?: Correction;
}

export interface CheckResult {
  verdict: Verdict;
  /** Zählt für Fortschritt/Testergebnis als richtig. */
  countsAsCorrect: boolean;
  hint?: Hint;
  /** Die akzeptierte Antwort, die am besten gepasst hat. */
  matched?: string;
}

const ARTICLE = /^(der|die|das)\s+/;
const PL_MAP: Record<string, string> = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };

/** Kleinschreibung, Satzzeichen und Mehrfach-Leerzeichen entfernen. */
export function normalize(s: string): string {
  return s
    .normalize('NFC')
    .toLowerCase()
    .replace(/…/g, '...')
    .replace(/[.,!?;:„“”"'`´()\-–]/g, (c) => (c === '-' ? ' ' : ''))
    .replace(/\s+/g, ' ')
    .trim();
}

export const stripPl = (s: string) => s.replace(/[ąćęłńóśźż]/g, (c) => PL_MAP[c]);
const eszett = (s: string) => s.replace(/ß/g, 'ss');

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Akzeptierte Antworten inkl. Nutzerkorrekturen (hinzugefügt / gesperrt). */
export function acceptedAnswers(word: Word, lang: Lang, correction?: Correction): string[] {
  const base = lang === 'de' ? word.acceptDe : word.acceptPl;
  const add = (lang === 'de' ? correction?.addDe : correction?.addPl) ?? [];
  const block = new Set(((lang === 'de' ? correction?.blockDe : correction?.blockPl) ?? []).map(normalize));
  return [...new Set([...base, ...add])].filter((a) => !block.has(normalize(a)));
}

interface Grade {
  rank: number; // kleiner = besser
  verdict: Verdict;
  hint?: Hint;
}

/** Vergleicht zwei Wortteile ohne Artikel. */
function compareCore(input: string, target: string, lang: Lang): Grade | null {
  if (input === target) return { rank: 0, verdict: 'correct' };
  if (eszett(input) === eszett(target)) return { rank: 1, verdict: 'correct', hint: 'eszett' };
  if (lang === 'pl' && stripPl(input) === stripPl(target)) return { rank: 2, verdict: 'correct', hint: 'diacritics' };
  if (target.startsWith('sich ') && input === target.slice(5)) return { rank: 4, verdict: 'almost', hint: 'sich-missing' };
  const a = eszett(lang === 'pl' ? stripPl(input) : input);
  const b = eszett(lang === 'pl' ? stripPl(target) : target);
  if (b.length >= 5 && levenshtein(a, b) <= 1) return { rank: 5, verdict: 'almost', hint: 'typo' };
  return null;
}

function grade(input: string, target: string, lang: Lang, articleRequired: boolean): Grade | null {
  const tArt = ARTICLE.exec(target)?.[1];
  const iArt = ARTICLE.exec(input)?.[1];
  if (lang !== 'de' || !tArt) return compareCore(input, target, lang);
  const core = compareCore(iArt ? input.replace(ARTICLE, '') : input, target.replace(ARTICLE, ''), lang);
  if (!core) return null;
  if (iArt && iArt !== tArt) return { rank: 8, verdict: 'wrong', hint: 'wrong-article' };
  if (!iArt) {
    return articleRequired
      ? { rank: 7, verdict: 'wrong', hint: 'article-missing' }
      : { rank: core.rank + 3, verdict: core.verdict, hint: core.hint ?? 'article-missing' };
  }
  return core;
}

/**
 * Prüft eine geschriebene Antwort.
 * @param lang Sprache, in der geantwortet wird.
 */
export function checkAnswer(rawInput: string, word: Word, lang: Lang, opts: CheckOptions): CheckResult {
  const input = normalize(rawInput);
  if (!input) return { verdict: 'wrong', countsAsCorrect: false };
  // Vom Nutzer als falsch markierte Eingaben gelten immer als falsch (auch bei Tippfehler-Toleranz)
  const blocked = (lang === 'de' ? opts.correction?.blockDe : opts.correction?.blockPl) ?? [];
  if (blocked.some((b) => normalize(b) === input)) return { verdict: 'wrong', countsAsCorrect: false };
  let best: (Grade & { matched: string }) | null = null;
  for (const target of acceptedAnswers(word, lang, opts.correction)) {
    const g = grade(input, normalize(target), lang, opts.articleRequired);
    if (g && (!best || g.rank < best.rank)) best = { ...g, matched: target };
  }
  if (!best) return { verdict: 'wrong', countsAsCorrect: false };

  let { verdict } = best;
  // Fehlende polnische Sonderzeichen: im Test je nach Einstellung nur "fast richtig"
  if (best.hint === 'diacritics' && opts.mode === 'test' && !opts.diacriticsLenientInTest) verdict = 'almost';
  const countsAsCorrect = verdict === 'correct' || (verdict === 'almost' && opts.mode === 'learn');
  return { verdict, countsAsCorrect, hint: best.hint, matched: best.matched };
}

/** Text der Antwort, wie er in "Korrekturen" gespeichert wird (bereinigt, Originalschreibung). */
export function cleanUserAnswer(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}
