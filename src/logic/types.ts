export type Lang = 'de' | 'pl';

/** Ein Wort aus public/modules/<id>.json (erzeugt von tools/parse-entry.mjs). */
export interface Word {
  id: string;
  nr: number;
  de: string;
  pl: string;
  kind: 'noun' | 'verb' | 'adj' | 'other';
  letter: string;
  acceptDe: string[];
  acceptPl: string[];
  article?: 'der' | 'die' | 'das';
  genitive?: string;
  plural?: string;
  forms?: string[];
}

export interface Module {
  id: string;
  title: string;
  version: string;
  source?: string;
  words: Word[];
}

export interface ModuleInfo {
  id: string;
  title: string;
  file: string;
  count: number;
  version: string;
}

/** Lernstand eines Wortes. Datumswerte als lokales 'YYYY-MM-DD'. */
export interface Progress {
  wordId: string;
  box: number; // 1..5 (Leitner)
  due: string;
  correct: number;
  wrong: number;
  difficult: boolean; // manuell markiert
  autoDifficult: boolean; // automatisch nach wiederholten Fehlern
  lastSeen: string;
}

/** Eigene Korrekturen des Nutzers an der Antwortprüfung eines Wortes. */
export interface Correction {
  wordId: string;
  addDe: string[];
  addPl: string[];
  blockDe: string[];
  blockPl: string[];
}

export type Direction = 'de-pl' | 'pl-de' | 'mixed';

/** Sprache der Oberfläche (die Vokabeln bleiben Deutsch ↔ Polnisch). */
export type UiLang = 'en' | 'pl';

export interface Settings {
  uiLang: UiLang;
  /** de-pl: deutsches Wort wird gezeigt, Antwort auf Polnisch. */
  direction: Direction;
  learnMode: 'flip' | 'write';
  articleRequired: boolean;
  /** Fehlende polnische Sonderzeichen zählen im Test als richtig. */
  diacriticsLenientInTest: boolean;
  audioAuto: boolean;
  sessionSize: number;
}

export const DEFAULT_SETTINGS: Settings = {
  uiLang: 'en',
  direction: 'mixed',
  learnMode: 'write',
  articleRequired: true,
  diacriticsLenientInTest: true,
  audioAuto: false,
  sessionSize: 20,
};

export interface TestResult {
  date: string;
  moduleId: string;
  letters: string[];
  total: number;
  correct: number;
}

export interface Stats {
  activeDays: string[]; // sortiert, eindeutige 'YYYY-MM-DD'
  testResults: TestResult[];
}
