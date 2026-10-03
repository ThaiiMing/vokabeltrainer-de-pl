// Liest Vokabeltabellen im Layout "Niemiecki – 1000 słów" (Nr. | Deutsch | Polnisch)
// aus einer PDF. Unterstützt unverschlüsselte und AES-256 (R5/R6) verschlüsselte Dateien
// mit leerem Benutzerpasswort. Keine Abhängigkeiten außer Node-Bordmitteln.
import crypto from 'node:crypto';
import zlib from 'node:zlib';

/** Spaltengrenzen (x-Koordinate in pt) – bei abweichendem Layout per Option überschreiben. */
export const DEFAULT_COLUMNS = { nrMax: 111.5, deMax: 297.6, yMin: 60, yMax: 790 };

function readLiteral(buf, start) {
  // start zeigt auf '(' ; liefert die Bytes des PDF-Strings
  let j = start + 1, depth = 1;
  const out = [];
  const esc = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 };
  for (;;) {
    const c = buf[j++];
    if (c === 0x5c) {
      const n = buf[j++];
      if (n >= 48 && n <= 55) {
        let o = n - 48;
        for (let k = 0; k < 2 && buf[j] >= 48 && buf[j] <= 55; k++) o = o * 8 + buf[j++] - 48;
        out.push(o & 255);
      } else if (n === 13 || n === 10) {
        if (n === 13 && buf[j] === 10) j++;
      } else out.push(esc[n] ?? n);
    } else if (c === 40) { depth++; out.push(c); }
    else if (c === 41) { if (--depth === 0) break; out.push(c); }
    else out.push(c);
  }
  return Buffer.from(out);
}

function sha256(...parts) {
  const h = crypto.createHash('sha256');
  for (const p of parts) h.update(p);
  return h.digest();
}

/** Algorithmus 2.B (PDF 2.0, R6) für ein leeres Passwort. */
function hashR6(password, salt, udata) {
  let k = sha256(password, salt, udata);
  for (let i = 0; ; i++) {
    const k1 = Buffer.concat(Array(64).fill(Buffer.concat([password, k, udata])));
    const c = crypto.createCipheriv('aes-128-cbc', k.subarray(0, 16), k.subarray(16, 32));
    c.setAutoPadding(false);
    const e = Buffer.concat([c.update(k1), c.final()]);
    let sum = 0;
    for (let b = 0; b < 16; b++) sum += e[b];
    const alg = ['sha256', 'sha384', 'sha512'][sum % 3];
    k = crypto.createHash(alg).update(e).digest();
    if (i >= 63 && e[e.length - 1] <= i - 32) break;
  }
  return k.subarray(0, 32);
}

function fileKey(buf, text) {
  const encPos = text.indexOf('/Filter /Standard');
  if (encPos < 0) return null;
  const dictStart = text.lastIndexOf('obj', encPos);
  const dict = text.slice(dictStart, text.indexOf('endobj', encPos));
  const r = Number(/\/R (\d+)/.exec(dict)?.[1]);
  if (r !== 5 && r !== 6) throw new Error(`Nicht unterstützte PDF-Verschlüsselung (R${r})`);
  const lit = (name) => readLiteral(buf, text.indexOf(`/${name} (`, dictStart) + name.length + 2);
  const U = lit('U'), UE = lit('UE');
  const empty = Buffer.alloc(0);
  const check = r === 5 ? sha256(U.subarray(32, 40)) : hashR6(empty, U.subarray(32, 40), empty);
  if (!check.equals(U.subarray(0, 32))) throw new Error('PDF benötigt ein Passwort zum Öffnen');
  const ik = r === 5 ? sha256(U.subarray(40, 48)) : hashR6(empty, U.subarray(40, 48), empty);
  const d = crypto.createDecipheriv('aes-256-cbc', ik, Buffer.alloc(16));
  d.setAutoPadding(false);
  return Buffer.concat([d.update(UE), d.final()]);
}

function readObjects(buf) {
  const text = buf.toString('latin1');
  const key = fileKey(buf, text);
  const objs = {};
  const re = /(\d+) 0 obj\r?\n/g;
  let m;
  while ((m = re.exec(text))) {
    const st = m.index + m[0].length;
    const body = text.slice(st, text.indexOf('endobj', st));
    const si = body.indexOf('stream');
    if (si < 0) { objs[m[1]] = { dict: body }; continue; }
    const dict = body.slice(0, si);
    const len = Number(/\/Length (\d+)/.exec(dict)[1]);
    let p = st + si + 6;
    if (buf[p] === 13) p++;
    if (buf[p] === 10) p++;
    let data = buf.subarray(p, p + len);
    if (key) {
      const c = crypto.createDecipheriv('aes-256-cbc', key, data.subarray(0, 16));
      data = Buffer.concat([c.update(data.subarray(16)), c.final()]);
    }
    if (/FlateDecode/.test(dict)) data = zlib.inflateSync(data);
    objs[m[1]] = { dict, data };
  }
  return objs;
}

function toUnicodeMap(cmap) {
  const map = {};
  const utf16 = (hex) => Buffer.from(hex, 'hex').swap16().toString('utf16le');
  for (const bl of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const y of bl[1].matchAll(/<([0-9A-F]+)>\s*<([0-9A-F]+)>/gi)) map[parseInt(y[1], 16)] = utf16(y[2]);
  for (const bl of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
    for (const y of bl[1].matchAll(/<([0-9A-F]+)>\s*<([0-9A-F]+)>\s*<([0-9A-F]+)>/gi)) {
      const a = parseInt(y[1], 16), b = parseInt(y[2], 16), c = parseInt(y[3], 16);
      for (let k = a; k <= b; k++) map[k] = String.fromCodePoint(c + k - a);
    }
  return map;
}

function fontsFor(objs, pageDict) {
  const res = /\/Resources (\d+) 0 R/.exec(pageDict)?.[1];
  const resDict = res ? objs[res].dict : pageDict;
  const fontRef = /\/Font (\d+) 0 R/.exec(resDict)?.[1];
  const fontDict = fontRef ? objs[fontRef].dict : (/\/Font\s*<<([\s\S]*?)>>/.exec(resDict)?.[1] ?? '');
  const fonts = {};
  for (const x of fontDict.matchAll(/\/(\w+) (\d+) 0 R/g)) {
    const tu = /\/ToUnicode (\d+)/.exec(objs[x[2]].dict)?.[1];
    fonts[x[1]] = tu ? toUnicodeMap(objs[tu].data.toString('latin1')) : {};
  }
  return fonts;
}

function pageTextItems(content, fonts) {
  const items = [];
  for (const bt of content.matchAll(/BT\s+([\d.]+) ([\d.]+) Td \/(\w+) [\d.]+ Tf([\s\S]*?)ET/g)) {
    const font = fonts[bt[3]] ?? {};
    let t = '';
    for (const p of bt[4].matchAll(/<([0-9A-Fa-f]+)>|\[([^\]]*)\]/g)) {
      const hex = p[1] ?? (p[2].match(/<([0-9A-Fa-f]+)>/g) ?? []).map((z) => z.slice(1, -1)).join('');
      for (let i = 0; i < hex.length; i += 2) t += font[parseInt(hex.substr(i, 2), 16)] ?? '';
    }
    items.push({ x: Number(bt[1]), y: Number(bt[2]), t });
  }
  return items;
}

/**
 * Extrahiert alle Tabellenzeilen als { nr, de, pl } (Originaltext, Zeilenumbrüche zu Leerzeichen).
 * @param {Buffer} buf PDF-Inhalt
 */
export function extractRows(buf, columns = DEFAULT_COLUMNS) {
  const objs = readObjects(buf);
  const pages = Object.keys(objs)
    .filter((n) => /\/Type \/Page\b/.test(objs[n].dict))
    .map(Number)
    .sort((a, b) => a - b);
  const rows = [];
  for (const pn of pages) {
    const dict = objs[pn].dict;
    const contentRef = /\/Contents (\d+)/.exec(dict)?.[1];
    if (!contentRef) continue;
    const items = pageTextItems(objs[contentRef].data.toString("latin1"), fontsFor(objs, dict))
      .filter((i) => i.y > columns.yMin && i.y < columns.yMax);
    const nums = items
      .filter((i) => i.x < columns.nrMax && /^\d+\.$/.test(i.t.trim()))
      .sort((a, b) => b.y - a.y);
    nums.forEach((n, k) => {
      const top = n.y + 3;
      const bottom = k + 1 < nums.length ? nums[k + 1].y + 3 : 0;
      const col = (lo, hi) =>
        items
          .filter((i) => i.x >= lo && i.x < hi && i.y <= top && i.y > bottom)
          .sort((a, b) => b.y - a.y || a.x - b.x)
          .reduce((acc, i, j, arr) => acc + (j && Math.abs(arr[j - 1].y - i.y) > 1 ? ' ' : '') + i.t, '')
          .replace(/\s+/g, ' ')
          .trim();
      rows.push({ nr: Number(n.t.trim().slice(0, -1)), de: col(columns.nrMax, columns.deMax), pl: col(columns.deMax, 10000) });
    });
  }
  return rows;
}
