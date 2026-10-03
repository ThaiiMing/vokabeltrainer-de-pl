import { addDays } from './srs';
import { DEFAULT_SETTINGS, type Correction, type Progress, type Settings, type Stats, type TestResult } from './types';

/** Minimaler Key-Value-Speicher (IndexedDB in der App, Map in Tests). */
export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

export function memoryKV(): KV {
  const m = new Map<string, unknown>();
  return {
    get: async <T,>(k: string) => structuredClone(m.get(k)) as T | undefined,
    set: async (k, v) => void m.set(k, structuredClone(v)),
  };
}

/** IndexedDB über idb-keyval; zusätzlich dauerhaften Speicher anfragen (gegen Safari-Aufräumen). */
export async function browserKV(): Promise<KV> {
  const { get, set } = await import('idb-keyval');
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* nicht unterstützt – kein Problem */
  }
  return { get, set };
}

export interface AppData {
  progress: Record<string, Progress>;
  settings: Settings;
  corrections: Record<string, Correction>;
  stats: Stats;
}

const emptyStats = (): Stats => ({ activeDays: [], testResults: [] });

export async function loadAll(kv: KV): Promise<AppData> {
  const [progress, settings, corrections, stats] = await Promise.all([
    kv.get<Record<string, Progress>>('progress'),
    kv.get<Partial<Settings>>('settings'),
    kv.get<Record<string, Correction>>('corrections'),
    kv.get<Stats>('stats'),
  ]);
  return {
    progress: progress ?? {},
    settings: { ...DEFAULT_SETTINGS, ...settings },
    corrections: corrections ?? {},
    stats: stats ?? emptyStats(),
  };
}

export const saveProgress = (kv: KV, p: AppData['progress']) => kv.set('progress', p);
export const saveSettings = (kv: KV, s: Settings) => kv.set('settings', s);
export const saveCorrections = (kv: KV, c: AppData['corrections']) => kv.set('corrections', c);
export const saveStats = (kv: KV, s: Stats) => kv.set('stats', s);

// ---------- Statistik ----------

export function recordActivity(stats: Stats, day: string): Stats {
  if (stats.activeDays.includes(day)) return stats;
  return { ...stats, activeDays: [...stats.activeDays, day].sort() };
}

export function recordTest(stats: Stats, result: TestResult): Stats {
  return { ...stats, testResults: [...stats.testResults, result] };
}

/** Lernserie in Tagen: zählt rückwärts ab heute (oder gestern, falls heute noch nicht gelernt). */
export function streak(stats: Stats, day: string): number {
  const days = new Set(stats.activeDays);
  let d = days.has(day) ? day : addDays(day, -1);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

// ---------- Backup ----------

export const BACKUP_VERSION = 1;

export function exportBackup(data: AppData, now = new Date()): string {
  return JSON.stringify({ app: 'vokabel-app', version: BACKUP_VERSION, exportedAt: now.toISOString(), ...data });
}

/** Nur die Korrekturen – diese Datei kann in tools/overrides übernommen werden. */
export function exportCorrections(corrections: AppData['corrections'], words: { id: string; nr: number; de: string }[]): string {
  const byId = new Map(words.map((w) => [w.id, w]));
  const list = Object.values(corrections).map((c) => ({ nr: byId.get(c.wordId)?.nr, de: byId.get(c.wordId)?.de, ...c }));
  return JSON.stringify({ app: 'vokabel-app', type: 'corrections', corrections: list }, null, 2);
}

export type BackupErrorCode = 'not-json' | 'wrong-app' | 'too-new' | 'incomplete';

/** Fehler beim Einlesen eines Backups; `code` wird in der Oberfläche übersetzt. */
export class BackupError extends Error {
  constructor(public code: BackupErrorCode) {
    super(`Invalid backup: ${code}`);
  }
}

export function parseBackup(json: string): AppData {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new BackupError('not-json');
  }
  const r = raw as Partial<AppData> & { app?: string; version?: number };
  if (r?.app !== 'vokabel-app' || typeof r.version !== 'number') throw new BackupError('wrong-app');
  if (r.version > BACKUP_VERSION) throw new BackupError('too-new');
  const isObj = (x: unknown) => typeof x === 'object' && x !== null && !Array.isArray(x);
  if (!isObj(r.progress) || !isObj(r.corrections)) throw new BackupError('incomplete');
  return {
    progress: r.progress!,
    settings: { ...DEFAULT_SETTINGS, ...r.settings },
    corrections: r.corrections!,
    stats: { ...emptyStats(), ...r.stats },
  };
}

export async function importBackup(kv: KV, json: string): Promise<AppData> {
  const data = parseBackup(json);
  await Promise.all([
    saveProgress(kv, data.progress),
    saveSettings(kv, data.settings),
    saveCorrections(kv, data.corrections),
    saveStats(kv, data.stats),
  ]);
  return data;
}
