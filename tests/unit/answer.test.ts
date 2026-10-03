import { describe, expect, it } from 'vitest';
import { acceptedAnswers, checkAnswer, levenshtein, normalize, type CheckOptions } from '../../src/logic/answer';
import { acceptUserAnswer, blockAnswer, emptyCorrection } from '../../src/logic/session';
import type { Module, Word } from '../../src/logic/types';
import modJson from '../../public/modules/a1.json';

const mod = modJson as Module;
const byNr = (nr: number) => mod.words.find((w) => w.nr === nr)!;
const learn: CheckOptions = { mode: 'learn', articleRequired: true, diacriticsLenientInTest: true };
const test: CheckOptions = { ...learn, mode: 'test' };

const baum: Word = {
  id: 'x-baum', nr: 0, de: 'der Baum, -(e)s, Bäume', pl: 'drzewo', kind: 'noun', letter: 'B',
  acceptDe: ['der Baum'], acceptPl: ['drzewo'], article: 'der',
};

describe('normalize / levenshtein', () => {
  it('ignoriert Groß-/Kleinschreibung, Satzzeichen, Leerzeichen', () => {
    expect(normalize('  Der   Baum! ')).toBe('der baum');
    expect(normalize('ani … ani')).toBe('ani ani');
  });
  it('zählt Editierabstand', () => {
    expect(levenshtein('baum', 'baum')).toBe(0);
    expect(levenshtein('abend', 'abnd')).toBe(1);
    expect(levenshtein('kitten', 'sitting')).toBe(3);
  });
});

describe('Deutsch', () => {
  it.each([
    ['der Baum', 'correct', undefined],
    ['Der Baum', 'correct', undefined],
    ['der baum.', 'correct', undefined],
    ['die Baum', 'wrong', 'wrong-article'],
    ['Baum', 'wrong', 'article-missing'],
    ['der Bäume', 'wrong', undefined],
    ['der Haus', 'wrong', undefined],
  ])('"%s" → %s', (input, verdict, hint) => {
    const r = checkAnswer(input, baum, 'de', learn);
    expect(r.verdict).toBe(verdict);
    expect(r.hint).toBe(hint);
  });

  it('ohne Artikel ist richtig (mit Hinweis), wenn Artikel nicht Pflicht ist', () => {
    const r = checkAnswer('Baum', baum, 'de', { ...learn, articleRequired: false });
    expect(r).toMatchObject({ verdict: 'correct', countsAsCorrect: true, hint: 'article-missing' });
  });

  it('ss statt ß ist richtig mit Hinweis', () => {
    const w = byNr(808); // süß
    expect(checkAnswer('süss', w, 'de', test)).toMatchObject({ verdict: 'correct', hint: 'eszett' });
  });

  it('beide Artikel bei der/das Laptop, Alternativen bei Arzt/Ärztin', () => {
    expect(checkAnswer('das Laptop', byNr(505), 'de', test).verdict).toBe('correct');
    expect(checkAnswer('der Laptop', byNr(505), 'de', test).verdict).toBe('correct');
    expect(checkAnswer('die Ärztin', byNr(42), 'de', test).verdict).toBe('correct');
  });

  it('Verben: nur der Infinitiv zählt', () => {
    expect(checkAnswer('abfahren', byNr(4), 'de', test).verdict).toBe('correct');
  });

  it('"sich" vergessen ist fast richtig', () => {
    const r = checkAnswer('fühlen', byNr(758), 'de', learn);
    expect(r).toMatchObject({ verdict: 'almost', hint: 'sich-missing', countsAsCorrect: true });
    expect(checkAnswer('fühlen', byNr(758), 'de', test).countsAsCorrect).toBe(false);
  });
});

describe('Polnisch', () => {
  it('jedes Synonym zählt', () => {
    const aber = byNr(3); // ale; jednak; ależ
    for (const a of ['ale', 'jednak', 'ależ']) expect(checkAnswer(a, aber, 'pl', test).verdict).toBe('correct');
    expect(checkAnswer('lekarka', byNr(42), 'pl', test).verdict).toBe('correct');
    expect(checkAnswer('jajko', byNr(194), 'pl', test).verdict).toBe('correct');
    expect(checkAnswer('jajo', byNr(194), 'pl', test).verdict).toBe('correct');
  });

  it('Klammerinhalt wird nicht verlangt', () => {
    expect(checkAnswer('odjeżdżać', byNr(4), 'pl', test).verdict).toBe('correct');
  });

  it('fehlende Sonderzeichen: Lernen richtig, Test je nach Einstellung', () => {
    const w = byNr(4); // odjeżdżać
    expect(checkAnswer('odjezdzac', w, 'pl', learn)).toMatchObject({ verdict: 'correct', hint: 'diacritics' });
    expect(checkAnswer('odjezdzac', w, 'pl', test)).toMatchObject({ verdict: 'correct', countsAsCorrect: true });
    expect(checkAnswer('odjezdzac', w, 'pl', { ...test, diacriticsLenientInTest: false })).toMatchObject({
      verdict: 'almost',
      countsAsCorrect: false,
    });
  });
});

describe('Tippfehler-Toleranz', () => {
  it('ein Tippfehler ab 5 Buchstaben ist fast richtig', () => {
    const w = byNr(29); // die Antwort
    expect(checkAnswer('die Antwrt', w, 'de', learn)).toMatchObject({ verdict: 'almost', hint: 'typo', countsAsCorrect: true });
    expect(checkAnswer('die Antwrt', w, 'de', test).countsAsCorrect).toBe(false);
  });
  it('kurze Wörter haben keine Toleranz', () => {
    expect(checkAnswer('ass', byNr(8), 'de', learn).verdict).toBe('wrong'); // acht
  });
  it('leere Eingabe ist falsch', () => {
    expect(checkAnswer('   ', baum, 'de', learn).verdict).toBe('wrong');
  });
});

describe('Korrekturen durch den Nutzer', () => {
  it('"Meine Antwort war richtig" → künftig akzeptiert', () => {
    expect(checkAnswer('roślina', baum, 'pl', test).verdict).toBe('wrong');
    const c = acceptUserAnswer(emptyCorrection(baum.id), 'pl', ' roślina ');
    expect(checkAnswer('roślina', baum, 'pl', { ...test, correction: c }).verdict).toBe('correct');
  });

  it('"War doch falsch" → exakte Eingabe gesperrt, auch bei Tippfehler-Treffer', () => {
    const w = byNr(29);
    const c1 = blockAnswer(emptyCorrection(w.id), 'de', 'die Antwrt');
    expect(checkAnswer('die Antwrt', w, 'de', { ...learn, correction: c1 }).verdict).toBe('wrong');
    expect(checkAnswer('die Antwort', w, 'de', { ...learn, correction: c1 }).verdict).toBe('correct');
  });

  it('gesperrte Originalantwort fällt aus der Liste, erneutes Akzeptieren hebt die Sperre auf', () => {
    let c = blockAnswer(emptyCorrection(baum.id), 'pl', 'drzewo');
    expect(acceptedAnswers(baum, 'pl', c)).toEqual([]);
    c = acceptUserAnswer(c, 'pl', 'drzewo');
    expect(c.blockPl).toEqual([]);
    expect(checkAnswer('drzewo', baum, 'pl', { ...test, correction: c }).verdict).toBe('correct');
  });
});

describe('alle 1000 Einträge', () => {
  it('jede akzeptierte Antwort ist in beiden Richtungen selbst richtig (Test-Modus)', () => {
    const failures: string[] = [];
    for (const w of mod.words) {
      for (const lang of ['de', 'pl'] as const) {
        for (const a of lang === 'de' ? w.acceptDe : w.acceptPl) {
          const r = checkAnswer(a, w, lang, test);
          if (r.verdict !== 'correct' || !r.countsAsCorrect) failures.push(`Nr. ${w.nr} ${lang}: "${a}" → ${r.verdict}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});
