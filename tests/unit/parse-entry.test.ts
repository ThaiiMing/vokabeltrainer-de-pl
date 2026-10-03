import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { expandOptional, inflect, parseDe, parseEntry, parsePl, letterOf, stripParens } from '../../tools/parse-entry.mjs';
import { extractRows } from '../../tools/pdf-extract.mjs';
import rows from '../../tools/rows/a1.json';
import overrides from '../../tools/overrides/a1.json';
import mod from '../../public/modules/a1.json';

describe('Hilfsfunktionen', () => {
  it('entfernt Klammern, auch unausgeglichene', () => {
    expect(stripParens('odjeżdżać (np. pociąg)')).toBe('odjeżdżać ');
    expect(stripParens('a (b (c) d) e')).toBe('a  e');
    expect(stripParens('backen (backt')).toBe('backen ');
  });
  it('expandiert optionale Buchstaben', () => {
    expect(expandOptional('jaj(k)o')).toEqual(['jajo', 'jajko']);
    expect(expandOptional('(po)wolny')).toEqual(['wolny', 'powolny']);
    expect(expandOptional('Zwetsch(g)e')).toEqual(['Zwetsche', 'Zwetschge']);
    expect(expandOptional('przeciw(ko)')).toEqual(['przeciw', 'przeciwko']);
  });
  it('bildet Plural- und Genitivformen', () => {
    expect(inflect('Abend', '-e')).toBe('Abende');
    expect(inflect('Abendessen', '-')).toBe('Abendessen');
    expect(inflect('Baum', '-(e)s')).toBe('Baum(e)s');
    expect(inflect('Bahnhof', '...höfe')).toBe('Bahnhöfe');
    expect(inflect('Ehemann', '...männer')).toBe('Ehemänner');
    expect(inflect('Apfel', 'Äpfel')).toBe('Äpfel');
    expect(inflect('Blut', 'ohne Plural')).toBeNull();
  });
  it('ermittelt den Kategorie-Buchstaben', () => {
    expect(letterOf('der Apfel')).toBe('A');
    expect(letterOf('übersetzen')).toBe('U');
    expect(letterOf('sich beeilen')).toBe('B');
  });
});

describe('Deutsch: nur der Teil vor Komma/Klammer zählt', () => {
  it.each([
    ['der Baum, -(e)s, Bäume', ['der Baum'], 'des Baum(e)s', 'die Bäume'],
    ['der Abend, -s, -e', ['der Abend'], 'des Abends', 'die Abende'],
    ['die Abfahrt, -, -en', ['die Abfahrt'], 'der Abfahrt', 'die Abfahrten'],
    ['der/das Laptop, -s, -e', ['der Laptop', 'das Laptop'], 'des Laptops', 'die Laptope'],
    ['das Baby, -s, -s / der Säugling, -s, -e', ['das Baby', 'der Säugling'], 'des Babys', 'die Babys'],
    ['das Benzin. -s, -e', ['das Benzin'], 'des Benzins', 'die Benzine'],
    ['das Blut, -(e)s, ohne Plural', ['das Blut'], 'des Blut(e)s', 'kein Plural'],
  ])('%s', (de, accept, genitive, plural) => {
    const r = parseDe(de);
    expect(r.acceptDe).toEqual(accept);
    expect(r.genitive).toBe(genitive);
    expect(r.plural).toBe(plural);
  });
  it.each([
    ['abfahren (fährt ab, fuhr ab, ist abgefahren)', ['abfahren'], 'verb'],
    ['alt (älter, am ältesten)', ['alt'], 'adj'],
    ['drinnen, drin', ['drinnen', 'drin'], 'other'],
    ['null/die Null, -, -en', ['null', 'die Null'], 'noun'],
    ['backen (backt/bäckt, backte/buk, hat gebacken', ['backen'], 'verb'],
  ])('%s', (de, accept, kind) => {
    const r = parseDe(de);
    expect(r.acceptDe).toEqual(accept);
    expect(r.kind).toBe(kind);
  });
});

describe('Polnisch: jedes Synonym zählt', () => {
  it.each([
    ['ale; jednak; ależ', ['ale', 'jednak', 'ależ']],
    ['lekarz/lekarka', ['lekarz', 'lekarka']],
    ['odjeżdżać (np. pociąg)', ['odjeżdżać']],
    ['wieczór (Guten Abend! = Dobry wieczór!)', ['wieczór']],
    ['jaj(k)o', ['jajo', 'jajko']],
    ['(po)wolny; pomału, wolno', ['wolny', 'powolny', 'pomału', 'wolno']],
    ['inni, -e', ['inni']],
    ['powód (aus welchem Grund = z jakiego powodu); też: dno (np. morza, rzeki itp.)', ['powód', 'dno']],
    ['(po)ranek; am Morgen = rano', ['ranek', 'poranek']],
    ['samochód ciężarowy; skrót: der LKW', ['samochód ciężarowy']],
    ['też, także', ['też', 'także']],
  ])('%s', (pl, accept) => {
    expect(parsePl(pl).acceptPl).toEqual(accept);
  });
});

describe('Modul a1 (alle 1000 Einträge)', () => {
  const words = rows.map((r) => parseEntry(r, 'a1', overrides));

  it('hat 1000 Einträge mit eindeutigen IDs und Nummern 1–1000', () => {
    expect(words).toHaveLength(1000);
    expect(new Set(words.map((w) => w.id)).size).toBe(1000);
    expect(words.map((w) => w.nr)).toEqual(Array.from({ length: 1000 }, (_, i) => i + 1));
  });

  it('jede Antwortliste ist gefüllt und sauber', () => {
    for (const w of words) {
      const ctx = `Nr. ${w.nr}: ${w.de} | ${w.pl}`;
      expect(w.acceptDe.length, ctx).toBeGreaterThan(0);
      expect(w.acceptPl.length, ctx).toBeGreaterThan(0);
      for (const a of [...w.acceptDe, ...w.acceptPl]) {
        expect(a, ctx).not.toMatch(/[=:;()„“”]/);
        expect(a.split(' ').length, ctx).toBeLessThanOrEqual(4);
        expect(a, ctx).toBe(a.trim());
      }
    }
  });

  it('Nomen haben einen Artikel, der auch in der Antwort steht', () => {
    for (const w of words.filter((x) => x.kind === 'noun' && x.article)) {
      expect(w.acceptDe.some((a) => /^(der|die|das) /.test(a)), `Nr. ${w.nr}`).toBe(true);
    }
  });

  it('jeder Eintrag hat einen Buchstaben A–Z', () => {
    for (const w of words) expect(w.letter, `Nr. ${w.nr}`).toMatch(/^[A-Z]$/);
  });

  it('public/modules/a1.json ist aktuell (gleich wie neu geparst)', () => {
    expect(mod.words).toEqual(JSON.parse(JSON.stringify(words)));
  });
});

const pdf = 'tools/source/a1.pdf';
describe.skipIf(!fs.existsSync(pdf))('PDF-Extraktion', () => {
  it('liefert dieselben Zeilen wie gespeichert', () => {
    expect(extractRows(fs.readFileSync(pdf))).toEqual(rows);
  });
});
