import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { buildTopicModule, splitAnswers, upsertIndex } from '../../tools/topic-module.mjs';
import { categories } from '../../src/logic/session';
import type { Module, ModuleInfo } from '../../src/logic/types';
import a1Json from '../../public/modules/a1.json';
import wohnenJson from '../../public/modules/wohnen.json';
import indexJson from '../../public/modules/index.json';
import wohnenSrc from '../../tools/topics/wohnen.json';

const a1 = a1Json as Module;
const wohnen = wohnenJson as Module;
const index = indexJson as ModuleInfo[];

/** Fingerabdruck der A1-Wort-IDs vom ersten veröffentlichten Stand (2026-10-03). */
const A1_IDS_SHA256 = 'df89d3315b8148e931994b058c3c07e6ecd62b4d75d5a4fa87e93bbc6ffdb8f1';

const minimal = (words: object[]) => ({ id: 'test', title: 'Test', version: '2026-11-28', categories: [{ name: 'Thema', words }] });

describe('Lernstand bestehender Nutzer bleibt erhalten', () => {
  it('die Wort-IDs des A1-Moduls sind unverändert', () => {
    const hash = createHash('sha256').update(a1.words.map((w) => w.id).join('\n')).digest('hex');
    expect(hash).toBe(A1_IDS_SHA256);
  });

  it('A1 bleibt erster Eintrag in index.json mit unveränderten Angaben', () => {
    expect(index[0]).toEqual({ id: 'a1', title: 'Deutsch A1 – 1000 Wörter', file: 'a1.json', count: 1000, version: '2026-10-03' });
  });

  it('keine Wort-ID kommt in zwei Modulen vor', () => {
    const ids = [...a1.words, ...wohnen.words].map((w) => w.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(wohnen.words.every((w) => w.id.startsWith('wohnen-'))).toBe(true);
  });

  it('eine korrigierte Übersetzung behält die Wort-ID', () => {
    const before = buildTopicModule(minimal([{ de: 'der Herd', pl: 'piekarnik' }]));
    const after = buildTopicModule(minimal([{ de: 'der Herd', pl: 'kuchenka', acceptPl: ['kuchenka', 'piekarnik'] }]));
    expect(after.words[0].id).toBe(before.words[0].id);
  });
});

describe('Modul „Wohnen“', () => {
  it('public/modules/wohnen.json passt zur Quelle in tools/topics', () => {
    expect(buildTopicModule(wohnenSrc, new Set(a1.words.map((w) => w.id)))).toEqual(wohnen);
  });

  it('ist in index.json mit richtiger Anzahl eingetragen', () => {
    expect(index.find((m) => m.id === 'wohnen')).toMatchObject({ file: 'wohnen.json', count: wohnen.words.length });
  });

  it('hat die Kategorien vom Arbeitsblatt', () => {
    expect(categories(wohnen.words)).toEqual([
      { letter: 'Möbel & Geräte', count: 35 },
      { letter: 'Zimmer', count: 10 },
    ]);
  });

  it('jedes Wort hat Artikel und Antworten in beiden Sprachen', () => {
    for (const w of wohnen.words) {
      expect(w.article, w.de).toMatch(/^(der|die|das)$/);
      expect(w.acceptDe[0].startsWith(`${w.article} `), w.de).toBe(true);
      expect(w.acceptPl.length, w.de).toBeGreaterThan(0);
    }
  });

  it('akzeptiert die Fassung vom Arbeitsblatt bei korrigierten Übersetzungen', () => {
    const find = (de: string) => wohnen.words.find((w) => w.acceptDe.includes(de))!;
    expect(find('der Herd').acceptPl).toEqual(['kuchenka', 'piekarnik']);
    expect(find('der Ofen').acceptPl).toContain('piekarnik');
    expect(find('der Kocher').acceptPl).toContain('kuchenka');
    expect(find('der Kamin').acceptPl).toContain('komin');
    expect(find('das Bad').acceptDe).toEqual(['das Badezimmer', 'das Bad']);
  });
});

describe('buildTopicModule', () => {
  it('leitet Antworten, Artikel und Wortart aus den Texten ab', () => {
    const [w] = buildTopicModule(minimal([{ de: 'das Sofa', pl: 'kanapa; sofa (mebel)', plural: 'die Sofas' }])).words;
    expect(w).toMatchObject({ nr: 1, kind: 'noun', article: 'das', letter: 'Thema', acceptDe: ['das Sofa'], acceptPl: ['kanapa', 'sofa'], plural: 'die Sofas' });
    expect(w).not.toHaveProperty('genitive');
  });

  it('erkennt Wörter ohne Artikel', () => {
    const [w] = buildTopicModule(minimal([{ de: 'wohnen', pl: 'mieszkać' }])).words;
    expect(w.kind).toBe('other');
    expect(w).not.toHaveProperty('article');
  });

  it.each([
    ['fehlende Übersetzung', minimal([{ de: 'der Tisch' }]), /"pl" fehlt/],
    ['leere Antwortliste', minimal([{ de: 'der Tisch', pl: 'stół', acceptPl: [] }]), /acceptPl/],
    ['doppeltes Wort', minimal([{ de: 'der Tisch', pl: 'stół' }, { de: 'der Tisch', pl: 'biurko' }]), /doppelte Wort-ID/],
    ['ungültige ID', { ...minimal([{ de: 'der Tisch', pl: 'stół' }]), id: 'Wohnen 1' }, /"id"/],
    ['ungültige Version', { ...minimal([{ de: 'der Tisch', pl: 'stół' }]), version: 'heute' }, /"version"/],
    ['leere Kategorie', { ...minimal([]), categories: [{ name: 'Leer', words: [] }] }, /keine Wörter/],
  ])('lehnt %s ab', (_, src, msg) => {
    expect(() => buildTopicModule(src)).toThrow(msg);
  });

  it('lehnt IDs ab, die ein anderes Modul schon belegt', () => {
    const id = buildTopicModule(minimal([{ de: 'der Tisch', pl: 'stół' }])).words[0].id;
    expect(() => buildTopicModule(minimal([{ de: 'der Tisch', pl: 'stół' }]), new Set([id]))).toThrow(/doppelte Wort-ID/);
  });

  it('splitAnswers entfernt Klammern und leere Teile', () => {
    expect(splitAnswers('das Badezimmer (auch: das Bad)')).toEqual(['das Badezimmer']);
    expect(splitAnswers('regał; ; półka')).toEqual(['regał', 'półka']);
  });
});

describe('upsertIndex', () => {
  const mod = { id: 'x', title: 'X', version: '2026-11-28', words: [{}, {}] };

  it('hängt neue Module hinten an und lässt die anderen unverändert', () => {
    const before = structuredClone(index);
    const next = upsertIndex(index, mod);
    expect(next.slice(0, index.length)).toEqual(index);
    expect(next.at(-1)).toEqual({ id: 'x', title: 'X', file: 'x.json', count: 2, version: '2026-11-28' });
    expect(index).toEqual(before);
  });

  it('ersetzt ein vorhandenes Modul an seiner Stelle', () => {
    const next = upsertIndex([{ id: 'x' }, { id: 'y' }], mod);
    expect(next.map((m: { id: string }) => m.id)).toEqual(['x', 'y']);
    expect(next[0].count).toBe(2);
  });
});
