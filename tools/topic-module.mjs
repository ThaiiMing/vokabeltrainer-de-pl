// Baut ein Themen-Modul (z. B. „Wohnen“) aus einer von Hand gepflegten Liste in tools/topics/<id>.json.
// Anders als bei den PDF-Modulen ist die Kategorie hier das Thema (Feld "letter" im Wort), nicht der Anfangsbuchstabe.
import { wordId } from './parse-entry.mjs';

const ARTICLE = /^(der|die|das)\s/;

/** Teilt "a; b" in ["a", "b"] und entfernt Klammerzusätze wie "(auch: …)". */
export function splitAnswers(text) {
  return text
    .replace(/\([^)]*\)/g, '')
    .split(';')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function fail(msg) {
  throw new Error(`Themenliste ungültig: ${msg}`);
}

function nonEmptyStrings(list, where) {
  if (!Array.isArray(list) || !list.length || list.some((s) => typeof s !== 'string' || !s.trim())) {
    fail(`${where} muss eine nicht leere Liste von Texten sein`);
  }
  return list.map((s) => s.replace(/\s+/g, ' ').trim());
}

function optionalText(value, where) {
  if (value !== undefined && (typeof value !== 'string' || !value.trim())) fail(`${where} muss ein Text sein`);
  return value?.trim();
}

function buildWord(entry, moduleId, category, nr) {
  const where = `Wort ${nr} (${entry?.de ?? '?'})`;
  if (typeof entry?.de !== 'string' || !entry.de.trim()) fail(`${where}: "de" fehlt`);
  if (typeof entry.pl !== 'string' || !entry.pl.trim()) fail(`${where}: "pl" fehlt`);

  const acceptDe = entry.acceptDe ? nonEmptyStrings(entry.acceptDe, `${where}: acceptDe`) : splitAnswers(entry.de);
  const acceptPl = entry.acceptPl ? nonEmptyStrings(entry.acceptPl, `${where}: acceptPl`) : splitAnswers(entry.pl);
  if (!acceptDe.length || !acceptPl.length) fail(`${where}: keine gültige Antwort`);
  const genitive = optionalText(entry.genitive, `${where}: genitive`);
  const plural = optionalText(entry.plural, `${where}: plural`);
  const article = (entry.de.match(ARTICLE) ?? acceptDe[0].match(ARTICLE))?.[1];

  return {
    // ID nur aus dem deutschen Eintrag: Korrekturen an der Übersetzung behalten den Lernstand.
    id: wordId(moduleId, entry.de, ''),
    nr,
    de: entry.de,
    pl: entry.pl,
    kind: article ? 'noun' : 'other',
    letter: category,
    acceptDe,
    acceptPl,
    ...(article && { article }),
    ...(genitive && { genitive }),
    ...(plural && { plural }),
  };
}

/**
 * @param {{id: string, title: string, version: string, source?: string, categories: {name: string, words: object[]}[]}} src
 * @param {Set<string>} [reservedIds] IDs anderer Module, die nicht vorkommen dürfen
 */
export function buildTopicModule(src, reservedIds = new Set()) {
  if (!/^[a-z0-9-]+$/.test(src?.id ?? '')) fail('"id" fehlt oder enthält andere Zeichen als a-z, 0-9, -');
  if (typeof src.title !== 'string' || !src.title.trim()) fail('"title" fehlt');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(src.version ?? '')) fail('"version" muss ein Datum JJJJ-MM-TT sein');
  if (!Array.isArray(src.categories) || !src.categories.length) fail('"categories" fehlt');

  const words = [];
  for (const cat of src.categories) {
    if (typeof cat?.name !== 'string' || !cat.name.trim()) fail('Kategorie ohne "name"');
    if (!Array.isArray(cat.words) || !cat.words.length) fail(`Kategorie "${cat.name}" hat keine Wörter`);
    for (const entry of cat.words) words.push(buildWord(entry, src.id, cat.name, words.length + 1));
  }

  const seen = new Set();
  for (const w of words) {
    if (seen.has(w.id) || reservedIds.has(w.id)) fail(`doppelte Wort-ID ${w.id} („${w.de}“)`);
    seen.add(w.id);
  }

  return {
    id: src.id,
    title: src.title,
    version: src.version,
    ...(src.source && { source: src.source }),
    words,
  };
}

/** Trägt ein Modul in index.json ein, ohne andere Einträge oder deren Reihenfolge zu verändern. */
export function upsertIndex(index, mod) {
  const entry = { id: mod.id, title: mod.title, file: `${mod.id}.json`, count: mod.words.length, version: mod.version };
  const i = index.findIndex((m) => m.id === mod.id);
  return i >= 0 ? index.map((m, j) => (j === i ? entry : m)) : [...index, entry];
}
