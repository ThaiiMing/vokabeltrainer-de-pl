import { describe, expect, it } from 'vitest';
import { addDays, applyResult, isDifficult, isDue, isLearned, isNew, newProgress, toggleDifficult } from '../../src/logic/srs';
import {
  buildLearnQueue, buildTest, categories, emptyCorrection, filterWords, isEmptyCorrection, pickDirection,
  removeFromCorrection, requeue, scorePercent, shuffle, acceptUserAnswer, blockAnswer,
} from '../../src/logic/session';
import {
  BackupError, exportBackup, exportCorrections, importBackup, loadAll, memoryKV, parseBackup,
  recordActivity, recordTest, saveProgress, saveSettings, streak,
} from '../../src/logic/storage';
import { DEFAULT_SETTINGS, type Module, type Progress, type Stats } from '../../src/logic/types';
import modJson from '../../public/modules/a1.json';

const mod = modJson as Module;
const DAY = '2026-10-03';

/** Deterministischer Zufall für Tests. */
function seeded(seed = 1) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

describe('Datum', () => {
  it('addiert Tage über Monats- und Jahresgrenzen', () => {
    expect(addDays('2026-10-03', 1)).toBe('2026-10-04');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('Leitner', () => {
  const p0 = newProgress('w', DAY);

  it('neues Wort ist neu und nicht fällig', () => {
    expect(isNew(p0)).toBe(true);
    expect(isDue(p0, DAY)).toBe(false);
  });

  it('richtig → nächstes Fach mit längerem Abstand', () => {
    const p1 = applyResult(p0, true, DAY);
    expect(p1).toMatchObject({ box: 2, due: '2026-10-05', correct: 1, lastSeen: DAY });
    const p2 = applyResult(p1, true, '2026-10-05');
    expect(p2).toMatchObject({ box: 3, due: '2026-10-09' });
    expect(isLearned(p2)).toBe(true);
  });

  it('Fach 5 ist das Maximum', () => {
    let p = p0;
    for (let i = 0; i < 8; i++) p = applyResult(p, true, DAY);
    expect(p.box).toBe(5);
    expect(p.due).toBe(addDays(DAY, 16));
  });

  it('falsch → zurück in Fach 1, heute wieder fällig', () => {
    const p = applyResult(applyResult(applyResult(p0, true, DAY), true, DAY), false, DAY);
    expect(p).toMatchObject({ box: 1, due: DAY, wrong: 1 });
    expect(isDue(p, DAY)).toBe(true);
  });

  it('nach 3 Fehlern automatisch schwierig, ab Fach 4 nicht mehr', () => {
    let p = p0;
    for (let i = 0; i < 3; i++) p = applyResult(p, false, DAY);
    expect(p.autoDifficult).toBe(true);
    expect(isDifficult(p)).toBe(true);
    for (let i = 0; i < 3; i++) p = applyResult(p, true, DAY);
    expect(p.box).toBe(4);
    expect(p.autoDifficult).toBe(false);
  });

  it('Wertung umdrehen = Ergebnis auf Vorher-Stand mit Gegenteil anwenden', () => {
    const before = applyResult(p0, true, DAY);
    const wrongly = applyResult(before, false, DAY);
    const fixed = applyResult(before, true, DAY);
    expect(wrongly.box).toBe(1);
    expect(fixed).toMatchObject({ box: 3, correct: 2, wrong: 0 });
  });

  it('manuell markieren und wieder entfernen', () => {
    const on = toggleDifficult(p0);
    expect(on.difficult).toBe(true);
    const off = toggleDifficult({ ...on, autoDifficult: true });
    expect(isDifficult(off)).toBe(false);
  });
});

describe('Kategorien und Abfragen', () => {
  it('Buchstaben-Kategorien alphabetisch, Summe 1000', () => {
    const cats = categories(mod.words);
    expect(cats.map((c) => c.letter)).toEqual([...cats.map((c) => c.letter)].sort());
    expect(cats.reduce((s, c) => s + c.count, 0)).toBe(1000);
    expect(cats.find((c) => c.letter === 'A')?.count).toBe(56);
  });

  it('Richtung: fest oder gemischt', () => {
    const rng = seeded();
    expect(pickDirection('de-pl', rng)).toEqual({ ask: 'de', answer: 'pl' });
    expect(pickDirection('pl-de', rng)).toEqual({ ask: 'pl', answer: 'de' });
    const mixed = Array.from({ length: 200 }, () => pickDirection('mixed', rng).ask);
    const de = mixed.filter((x) => x === 'de').length;
    expect(de).toBeGreaterThan(70);
    expect(de).toBeLessThan(130);
  });

  it('Filter nach Buchstaben, schwierig, fällig', () => {
    const [a, b] = mod.words;
    const progress: Record<string, Progress> = {
      [a.id]: { ...applyResult(newProgress(a.id, DAY), false, DAY), difficult: true },
    };
    expect(filterWords(mod.words, progress, { letters: ['C'] }, DAY)).toHaveLength(3);
    expect(filterWords(mod.words, progress, { onlyDifficult: true }, DAY).map((w) => w.id)).toEqual([a.id]);
    expect(filterWords(mod.words, progress, { onlyDue: true }, DAY).map((w) => w.id)).toEqual([a.id]);
    expect(filterWords([b], progress, { onlyDue: true }, DAY)).toEqual([]);
  });

  it('Lernrunde: fällige zuerst, Größe begrenzt', () => {
    const words = mod.words.filter((w) => w.letter === 'A');
    const due = words[10];
    const progress = { [due.id]: applyResult(newProgress(due.id, DAY), false, DAY) };
    const q = buildLearnQueue(words, progress, 10, 'mixed', DAY, seeded(3));
    expect(q).toHaveLength(10);
    expect(q[0].word.id).toBe(due.id);
    expect(new Set(q.map((c) => c.word.id)).size).toBe(10);
  });

  it('schwierige Wörter kommen öfter dran', () => {
    const words = mod.words.slice(0, 100);
    const hard = new Set(words.slice(0, 10).map((w) => w.id));
    const progress: Record<string, Progress> = {};
    for (const w of words) {
      progress[w.id] = { ...applyResult(newProgress(w.id, DAY), true, DAY), difficult: hard.has(w.id) };
    }
    const rng = seeded(7);
    let hits = 0;
    for (let i = 0; i < 200; i++) hits += buildLearnQueue(words, progress, 10, 'de-pl', DAY, rng).filter((c) => hard.has(c.word.id)).length;
    // ohne Gewichtung wären es im Mittel 1 von 10 → 200; mit Gewichtung mindestens doppelt so viele
    expect(hits).toBeGreaterThan(400);
  });

  it('falsche Karte wird nach 3 Karten erneut eingereiht', () => {
    const q = buildTest(mod.words.slice(0, 6), 'de-pl', seeded());
    const r = requeue(q, 0);
    expect(r).toHaveLength(7);
    expect(r[4]).toBe(q[0]);
    expect(requeue(q.slice(0, 2), 1).at(-1)).toBe(q[1]);
  });

  it('Test enthält alle Wörter der Auswahl genau einmal (oder Limit)', () => {
    const words = mod.words.filter((w) => w.letter === 'B');
    const t = buildTest(words, 'mixed', seeded());
    expect(t).toHaveLength(words.length);
    expect(new Set(t.map((c) => c.word.id)).size).toBe(words.length);
    expect(buildTest(words, 'mixed', seeded(), 20)).toHaveLength(20);
    expect(shuffle([1, 2, 3], seeded()).sort()).toEqual([1, 2, 3]);
  });

  it('Prozentwert', () => {
    expect(scorePercent(17, 20)).toBe(85);
    expect(scorePercent(0, 0)).toBe(0);
  });
});

describe('Korrektur-Listen', () => {
  it('hinzufügen, sperren, zurücknehmen', () => {
    let c = acceptUserAnswer(emptyCorrection('w'), 'de', 'Haus');
    c = acceptUserAnswer(c, 'de', 'haus'); // keine Dublette
    expect(c.addDe).toEqual(['haus']);
    c = blockAnswer(c, 'de', 'Haus');
    expect(c).toMatchObject({ addDe: [], blockDe: ['Haus'] });
    c = removeFromCorrection(c, 'blockDe', 'haus');
    expect(isEmptyCorrection(c)).toBe(true);
    expect(blockAnswer(c, 'pl', '  ')).toBe(c);
  });
});

describe('Speicher, Statistik, Backup', () => {
  it('lädt Standardwerte und speichert dauerhaft', async () => {
    const kv = memoryKV();
    const empty = await loadAll(kv);
    expect(empty).toEqual({ progress: {}, settings: DEFAULT_SETTINGS, corrections: {}, stats: { activeDays: [], testResults: [] } });
    await saveProgress(kv, { w: newProgress('w', DAY) });
    await saveSettings(kv, { ...DEFAULT_SETTINGS, direction: 'pl-de' });
    const again = await loadAll(kv);
    expect(again.progress.w.box).toBe(1);
    expect(again.settings.direction).toBe('pl-de');
  });

  it('Lernserie zählt zusammenhängende Tage', () => {
    let s: Stats = { activeDays: [], testResults: [] };
    for (const d of ['2026-09-29', '2026-10-01', '2026-10-02', '2026-10-02']) s = recordActivity(s, d);
    expect(s.activeDays).toEqual(['2026-09-29', '2026-10-01', '2026-10-02']);
    expect(streak(s, DAY)).toBe(2); // heute noch nicht gelernt → ab gestern
    expect(streak(recordActivity(s, DAY), DAY)).toBe(3);
    expect(streak(s, '2026-10-10')).toBe(0);
    s = recordTest(s, { date: DAY, moduleId: 'a1', letters: ['A'], total: 10, correct: 9 });
    expect(s.testResults).toHaveLength(1);
  });

  it('Backup: Export → Import ergibt dieselben Daten', async () => {
    const kv = memoryKV();
    const data = {
      progress: { w: applyResult(newProgress('w', DAY), true, DAY) },
      settings: { ...DEFAULT_SETTINGS, learnMode: 'flip' as const },
      corrections: { w: acceptUserAnswer(emptyCorrection('w'), 'pl', 'dom') },
      stats: { activeDays: [DAY], testResults: [] },
    };
    await importBackup(kv, exportBackup(data));
    expect(await loadAll(kv)).toEqual(data);
  });

  it('Backup: ungültige Dateien werden verständlich abgelehnt', () => {
    const code = (json: string) => {
      try {
        parseBackup(json);
      } catch (e) {
        expect(e).toBeInstanceOf(BackupError);
        return (e as BackupError).code;
      }
    };
    expect(code('kein json')).toBe('not-json');
    expect(code('{"app":"andere"}')).toBe('wrong-app');
    expect(code('{"app":"vokabel-app","version":99}')).toBe('too-new');
    expect(code('{"app":"vokabel-app","version":1}')).toBe('incomplete');
  });

  it('Korrekturen-Export enthält Nummer und deutsches Wort', () => {
    const w = mod.words[0];
    const json = JSON.parse(exportCorrections({ [w.id]: acceptUserAnswer(emptyCorrection(w.id), 'pl', 'wieczorek') }, mod.words));
    expect(json.corrections[0]).toMatchObject({ nr: 1, de: w.de, addPl: ['wieczorek'] });
  });
});

describe('Polnische Mehrzahl', () => {
  it.each([
    [1, 'słowo'], [2, 'słowa'], [4, 'słowa'], [5, 'słów'], [12, 'słów'], [14, 'słów'], [22, 'słowa'], [25, 'słów'], [112, 'słów'], [1000, 'słów'],
  ])('%i → %s', async (n, form) => {
    const { plPlural } = await import('../../src/ui/i18n');
    expect(plPlural(n, 'słowo', 'słowa', 'słów')).toBe(form);
  });
});
