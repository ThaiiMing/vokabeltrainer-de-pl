#!/usr/bin/env node
// Wandelt eine Vokabel-PDF (Layout "1000 słów") in ein App-Modul um.
// Aufruf: node tools/pdf2module.mjs <pdf> <modul-id> "<Titel>" [--rows-out rows.json]
// Ergebnis: public/modules/<modul-id>.json + Eintrag in public/modules/index.json
import fs from 'node:fs';
import path from 'node:path';
import { extractRows } from './pdf-extract.mjs';
import { parseEntry } from './parse-entry.mjs';

const [pdfPath, moduleId, title] = process.argv.slice(2);
if (!pdfPath || !moduleId || !title) {
  console.error('Aufruf: node tools/pdf2module.mjs <pdf> <modul-id> "<Titel>"');
  process.exit(1);
}

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const rows = extractRows(fs.readFileSync(pdfPath));
if (!rows.length) throw new Error('Keine Tabellenzeilen gefunden – Layout prüfen (Spaltengrenzen in pdf-extract.mjs).');

const overridePath = path.join(root, 'tools', 'overrides', `${moduleId}.json`);
const overrides = fs.existsSync(overridePath) ? JSON.parse(fs.readFileSync(overridePath, 'utf8')) : {};

// Rohzeilen sichern, damit Tests und spätere Korrekturen ohne PDF laufen
fs.writeFileSync(path.join(root, 'tools', 'rows', `${moduleId}.json`), JSON.stringify(rows, null, 1));

const words = rows.map((r) => parseEntry(r, moduleId, overrides));
const mod = { id: moduleId, title, version: new Date().toISOString().slice(0, 10), source: 'Marcin Perliński, „Niemiecki – 1000 słów“ (2015)', words };
const outDir = path.join(root, 'public', 'modules');
fs.writeFileSync(path.join(outDir, `${moduleId}.json`), JSON.stringify(mod));

const indexPath = path.join(outDir, 'index.json');
const index = fs.existsSync(indexPath) ? JSON.parse(fs.readFileSync(indexPath, 'utf8')) : [];
const entry = { id: moduleId, title, file: `${moduleId}.json`, count: words.length, version: mod.version };
const i = index.findIndex((m) => m.id === moduleId);
if (i >= 0) index[i] = entry; else index.push(entry);
fs.writeFileSync(indexPath, JSON.stringify(index, null, 2));

console.log(`${words.length} Wörter → public/modules/${moduleId}.json`);
