import { createContext } from 'preact';
import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { today } from '../logic/srs';
import {
  browserKV, importBackup, loadAll, recordActivity, saveCorrections, saveProgress, saveSettings, saveStats,
  type AppData, type KV,
} from '../logic/storage';
import type { Correction, Module, ModuleInfo, Progress, Settings, Stats } from '../logic/types';
import { StatsView } from './extras';
import { bootStrings, STRINGS, type Strings } from './i18n';
import { Learn } from './Learn';
import { Test } from './Test';
import { Home, ModuleView, SettingsView } from './views';
import { WordEdit, WordList } from './Words';

export type Route =
  | { name: 'home' }
  | { name: 'module'; moduleId: string }
  | { name: 'learn'; moduleId: string; letters: string[]; onlyDifficult: boolean; onlyDue: boolean }
  | { name: 'test'; moduleId: string; letters: string[]; onlyDifficult: boolean }
  | { name: 'words'; moduleId: string }
  | { name: 'word'; moduleId: string; wordId: string }
  | { name: 'stats' }
  | { name: 'settings' };

export interface AppCtx {
  data: AppData;
  modules: Module[];
  route: Route;
  go(route: Route): void;
  updateProgress(p: Progress): void;
  updateCorrection(c: Correction): void;
  updateSettings(s: Settings): void;
  updateStats(f: (s: Stats) => Stats): void;
  replaceData(d: AppData): void;
  /** Backup-Datei einspielen (ersetzt alle Lerndaten). */
  importJson(json: string): Promise<void>;
}

const Ctx = createContext<AppCtx | null>(null);
export const useApp = () => useContext(Ctx)!;
/** Texte in der eingestellten Oberflächensprache. */
export const useT = (): Strings => STRINGS[useContext(Ctx)!.data.settings.uiLang] ?? STRINGS.en;

async function loadModules(): Promise<Module[]> {
  const res = await fetch('modules/index.json');
  if (!res.ok) throw new Error('Modulliste nicht gefunden');
  const index: ModuleInfo[] = await res.json();
  const results = await Promise.allSettled(
    index.map(async (m) => {
      const r = await fetch(`modules/${m.file}`);
      if (!r.ok) throw new Error(`modules/${m.file}: ${r.status}`);
      return (await r.json()) as Module;
    }),
  );
  // Ein fehlendes Modul darf die übrigen (und den Lernstand darin) nicht unbenutzbar machen
  const loaded = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (!loaded.length) {
    const first = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    throw new Error(first ? String((first.reason as Error)?.message ?? first.reason) : 'Keine Module');
  }
  return loaded;
}

export function App() {
  const [data, setData] = useState<AppData | null>(null);
  const [modules, setModules] = useState<Module[]>([]);
  const [route, setRoute] = useState<Route>({ name: 'home' });
  // Jeder Seitenwechsel bekommt einen neuen Schlüssel → "Neue Runde"/"Test wiederholen" starten frisch
  const [routeKey, setRouteKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const kv = useRef<KV | null>(null);
  const dataRef = useRef<AppData | null>(null);

  useEffect(() => {
    (async () => {
      try {
        kv.current = await browserKV();
        const [d, mods] = await Promise.all([loadAll(kv.current), loadModules()]);
        dataRef.current = d;
        setData(d);
        setModules(mods);
      } catch (e) {
        setError(bootStrings().loadError((e as Error).message));
      }
    })();
  }, []);

  const strings = data ? (STRINGS[data.settings.uiLang] ?? STRINGS.en) : bootStrings();
  useEffect(() => {
    if (data) document.documentElement.lang = data.settings.uiLang;
  }, [data?.settings.uiLang]);
  const persist = (p: Promise<void>) => p.catch((e) => setError(strings.saveError((e as Error).message)));
  const commit = (next: AppData) => {
    dataRef.current = next;
    setData(next);
  };

  if (error && !data) return <p class="error" data-testid="error">{error}</p>;
  if (!data || !modules.length) return <p class="loading">{strings.loading}</p>;

  const ctx: AppCtx = {
    data,
    modules,
    route,
    go: (r) => {
      setRoute(r);
      setRouteKey((k) => k + 1);
      window.scrollTo(0, 0);
    },
    updateProgress: (p) => {
      const d = dataRef.current!;
      const stats = recordActivity(d.stats, today());
      const next = { ...d, progress: { ...d.progress, [p.wordId]: p }, stats };
      commit(next);
      persist(saveProgress(kv.current!, next.progress));
      if (stats !== d.stats) persist(saveStats(kv.current!, stats));
    },
    updateCorrection: (c) => {
      const d = dataRef.current!;
      const next = { ...d, corrections: { ...d.corrections, [c.wordId]: c } };
      commit(next);
      persist(saveCorrections(kv.current!, next.corrections));
    },
    updateSettings: (s) => {
      commit({ ...dataRef.current!, settings: s });
      persist(saveSettings(kv.current!, s));
    },
    updateStats: (f) => {
      const d = dataRef.current!;
      const stats = f(d.stats);
      commit({ ...d, stats });
      persist(saveStats(kv.current!, stats));
    },
    replaceData: (d) => commit(d),
    importJson: async (json) => commit(await importBackup(kv.current!, json)),
  };

  return (
    <Ctx.Provider value={ctx}>
      {error && (
        <p class="error" role="alert" onClick={() => setError(null)}>
          {error}
        </p>
      )}
      {route.name === 'home' && <Home />}
      {route.name === 'module' && <ModuleView moduleId={route.moduleId} />}
      {route.name === 'learn' && <Learn {...route} key={routeKey} />}
      {route.name === 'test' && <Test {...route} key={routeKey} />}
      {route.name === 'words' && <WordList moduleId={route.moduleId} />}
      {route.name === 'word' && <WordEdit {...route} key={routeKey} />}
      {route.name === 'stats' && <StatsView />}
      {route.name === 'settings' && <SettingsView />}
    </Ctx.Provider>
  );
}

/** Kopfzeile mit Zurück-Knopf. */
export function Header({ title, back }: { title: string; back?: Route }) {
  const { go } = useApp();
  const t = useT();
  return (
    <header class="top">
      {back ? (
        <button class="icon" aria-label={t.back} data-testid="back" onClick={() => go(back)}>
          ‹
        </button>
      ) : (
        <span class="icon-spacer" />
      )}
      <h1>{title}</h1>
      <button class="icon" aria-label={t.settings} data-testid="nav-settings" onClick={() => go({ name: 'settings' })}>
        {'⚙︎'}
      </button>
    </header>
  );
}
