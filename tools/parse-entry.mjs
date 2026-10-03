// Wandelt eine Tabellenzeile { nr, de, pl } in ein Wort-Objekt der App um.
// Kernstück: die Listen akzeptierter Antworten (acceptDe / acceptPl).

/** Entfernt Klammerinhalte (auch verschachtelt/unausgeglichen). */
export function stripParens(text) {
  let out = '', depth = 0;
  for (const ch of text) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (!depth) out += ch;
  }
  return out;
}

const OPTIONAL = /\((\p{L}{1,4})\)(?=\p{L})|(?<=\p{L})\((\p{L}{1,4})\)/u;

/** "jaj(k)o" → ["jajo", "jajko"], "(po)wolny" → ["wolny", "powolny"]. */
export function expandOptional(text) {
  const m = OPTIONAL.exec(text);
  if (!m) return [text];
  const inner = m[1] ?? m[2];
  const before = text.slice(0, m.index), after = text.slice(m.index + m[0].length);
  return [...expandOptional(before + after), ...expandOptional(before + inner + after)];
}

/** Ersetzt optionale Buchstaben durch Platzhalter, damit stripParens sie nicht entfernt. */
const protectOptional = (t) => t.replace(new RegExp(OPTIONAL.source, 'gu'), (_, a, b) => `‹${a ?? b}›`);
const unprotect = (t) => t.replace(/‹/g, '(').replace(/›/g, ')');

const clean = (s) => s.replace(/\s+/g, ' ').replace(/^[\s.,;:!?„“”"]+|[\s.,;:!?„“”"]+$/g, '').trim();
const uniq = (arr) => [...new Set(arr.filter(Boolean))];

/** Bildet Plural/Genitiv aus Kurzformen wie "-e", "-(e)s", "...höfe". */
export function inflect(lemma, suffix) {
  const s = suffix.trim();
  if (!s || /ohne|kein|sorten/.test(s)) return null;
  if (s === '-') return lemma;
  if (s.startsWith('...')) {
    const tail = s.slice(3);
    const norm = (x) => x.toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u');
    const i = norm(lemma).lastIndexOf(norm(tail).slice(0, 2));
    return i >= 0 ? lemma.slice(0, i) + tail : null;
  }
  if (s.startsWith('-')) return lemma + s.slice(1);
  return s;
}

function parseNoun(alt, inheritedArticle) {
  const m = /^(?:((?:der|die|das)(?:\/(?:der|die|das))*) )?([^,]+)(?:,\s*([^,]*))?(?:,\s*(.*))?$/.exec(alt.trim());
  const articles = m[1] ? m[1].split('/') : inheritedArticle ? [inheritedArticle] : [];
  const lemmas = expandOptional(m[2].replace(/\s+\(.*$/, '').trim());
  const genSuffix = m[3]?.split('/')[0];
  const plSuffix = m[4]?.split('/')[0];
  const lemma = lemmas[0];
  const genitiveArticle = articles[0] === 'die' ? 'der' : 'des';
  const genitive = genSuffix && articles.length ? `${genitiveArticle} ${inflect(lemma, genSuffix) ?? lemma}` : undefined;
  const pluralWord = plSuffix ? inflect(lemma, plSuffix) : null;
  const plural = pluralWord ? `die ${pluralWord}` : plSuffix && /ohne|kein/.test(plSuffix) ? 'kein Plural' : undefined;
  const accept = articles.length ? articles.flatMap((a) => lemmas.map((l) => `${a} ${l}`)) : lemmas;
  return { articles, lemma, genitive, plural, accept };
}

/** Korrigiert Satzfehler der Vorlage: "Benzin. -s" → "Benzin, -s", "-n -n" → "-n, -n". */
export function normalizeDe(de) {
  return de
    .replace(/(\p{L})\. (?=-)/gu, '$1, ')
    .replace(/(-\p{L}*)\. (?=-)/gu, '$1, ')
    .replace(/, (-\p{L}*) (-\p{L}*)$/u, ', $1, $2');
}

/** Deutscher Teil. */
export function parseDe(rawDe) {
  const de = normalizeDe(rawDe);
  const nounLike = /^(der|die|das)(\/(der|die|das))? \p{Lu}/u.test(de) || /^\p{L}+\/(der|die|das) /u.test(de);
  if (nounLike) {
    // Alternativen: " / " zwischen vollständigen Einträgen oder "/" zwischen Wortformen im Kopf
    const head = de.split(',')[0];
    const alts = de.includes(' / ')
      ? de.split(' / ')
      : head.includes('/') && !/^(der|die|das)\//.test(head)
        ? head.split('/').map((h, i, arr) => (i === arr.length - 1 ? h + de.slice(head.length) : h))
        : [de];
    const parsed = [];
    for (const alt of alts) {
      const a = alt.trim();
      const startsLower = /^\p{Ll}/u.test(a) && !/^(der|die|das)\b/.test(a);
      parsed.push(startsLower ? { articles: [], lemma: a, accept: [a] } : parseNoun(a, parsed[0]?.articles[0]));
    }
    const main = parsed.find((p) => p.articles.length) ?? parsed[0];
    return {
      kind: 'noun',
      article: main.articles[0],
      lemma: main.lemma,
      genitive: main.genitive,
      plural: main.plural,
      acceptDe: uniq(parsed.flatMap((p) => p.accept).map(clean)),
    };
  }
  const paren = /^([^(]*)\((.*?)\)?$/.exec(de);
  const head = paren ? paren[1] : de;
  const forms = paren ? paren[2].split(',').map(clean).filter(Boolean) : undefined;
  const kind = forms?.length === 3 ? 'verb' : forms?.length === 2 ? 'adj' : 'other';
  const acceptDe = uniq(
    head
      .split(/,|\//)
      .map(clean)
      .filter((p) => p && !p.startsWith('-') && !p.startsWith('...'))
      .flatMap(expandOptional),
  );
  return { kind, lemma: acceptDe[0], forms, acceptDe };
}

// Nur mit Doppelpunkt ein Hinweis – "ale" (= aber) und "też" (= auch) sind sonst selbst Vokabeln.
const NOTE_PREFIX = /^(też|także|również|skrót|ale|lub|albo)\s*:\s*/i;

/** Polnischer Teil: jedes Synonym ist eine akzeptierte Antwort. */
export function parsePl(pl) {
  const text = stripParens(protectOptional(pl));
  const accept = [];
  for (let seg of text.split(';')) {
    seg = seg.trim();
    seg = seg.split(/[„“]/)[0]; // zitierte deutsche Einschübe abschneiden
    if (!seg.trim() || seg.includes('=')) continue;
    const hadPrefix = NOTE_PREFIX.test(seg);
    seg = seg.replace(NOTE_PREFIX, '');
    for (const part of seg.split(/,|\//)) {
      const p = clean(part);
      if (!p || p.startsWith('-') || /[=:„“”]/.test(p) || p.includes('...')) continue;
      if (p.split(' ').length > (hadPrefix ? 3 : 4)) continue;
      if (/\b(der|die|das)\b/.test(p)) continue; // deutsche Einschübe
      accept.push(...expandOptional(unprotect(p)));
    }
  }
  return { acceptPl: uniq(accept.map(clean)) };
}

/** Anfangsbuchstabe für die Kategorie (ohne Artikel/"sich", Umlaute → Grundbuchstabe). */
export function letterOf(lemma) {
  const w = lemma.replace(/^(der|die|das|sich)\s+/i, '').replace(/^[^\p{L}]+/u, '');
  return w.charAt(0).normalize('NFD').charAt(0).toUpperCase();
}

/** Stabile ID (FNV-1a, 32 bit) aus deutschem und polnischem Originaltext. */
export function wordId(moduleId, de, pl) {
  let h = 0x811c9dc5;
  for (const ch of `${de}|${pl}`) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${moduleId}-${h.toString(36)}`;
}

/**
 * @param {{nr:number, de:string, pl:string}} row
 * @param {string} moduleId
 * @param {Record<string, {acceptDe?: string[], acceptPl?: string[], article?: string, genitive?: string, plural?: string, forms?: string[]}>} overrides
 */
export function parseEntry(row, moduleId, overrides = {}) {
  const de = parseDe(row.de);
  const pl = parsePl(row.pl);
  const o = overrides[row.nr] ?? {};
  const acceptDe = o.acceptDe ?? de.acceptDe;
  const word = {
    id: wordId(moduleId, row.de, row.pl),
    nr: row.nr,
    de: row.de,
    pl: row.pl,
    kind: de.kind,
    letter: letterOf(de.lemma || acceptDe[0] || row.de),
    acceptDe,
    acceptPl: o.acceptPl ?? pl.acceptPl,
  };
  if (de.article) word.article = de.article;
  if (de.genitive) word.genitive = de.genitive;
  if (de.plural) word.plural = de.plural;
  if (de.forms) word.forms = de.forms;
  for (const key of ['article', 'genitive', 'plural', 'forms']) if (o[key] !== undefined) word[key] = o[key];
  return word;
}
