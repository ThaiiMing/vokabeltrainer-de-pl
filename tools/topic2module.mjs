#!/usr/bin/env node
// Wandelt eine Themenliste (tools/topics/<id>.json) in ein App-Modul um.
// Aufruf: node tools/topic2module.mjs tools/topics/<id>.json
// Ergebnis: public/modules/<id>.json + Eintrag in public/modules/index.json (andere Module bleiben unverändert)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTopicModule, upsertIndex } from './topic-module.mjs';

const [srcPath] = process.argv.slice(2);
if (!srcPath) {
  console.error('Aufruf: node tools/topic2module.mjs tools/topics/<id>.json');
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'modules');
const indexPath = path.join(outDir, 'index.json');

try {
  const index = fs.existsSync(indexPath) ? JSON.parse(fs.readFileSync(indexPath, 'utf8')) : [];
  const src = JSON.parse(fs.readFileSync(srcPath, 'utf8'));
  // IDs aller anderen Module sammeln, damit kein Lernstand doppelt belegt wird
  const reserved = new Set(
    index
      .filter((m) => m.id !== src.id)
      .flatMap((m) => JSON.parse(fs.readFileSync(path.join(outDir, m.file), 'utf8')).words.map((w) => w.id)),
  );
  const mod = buildTopicModule(src, reserved);
  fs.writeFileSync(path.join(outDir, `${mod.id}.json`), JSON.stringify(mod));
  fs.writeFileSync(indexPath, JSON.stringify(upsertIndex(index, mod), null, 2));
  console.log(`${mod.words.length} Wörter → public/modules/${mod.id}.json`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
