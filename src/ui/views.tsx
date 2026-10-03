import { useState } from 'preact/hooks';
import { categories, filterWords } from '../logic/session';
import { isDifficult, isDue, isLearned, today } from '../logic/srs';
import { streak } from '../logic/storage';
import type { Direction, Settings } from '../logic/types';
import { Header, useApp } from './App';
import { BackupSection } from './extras';
import { MAX_TEST_SIZE } from './Test';

const HINT_KEY = 'install-hint-dismissed';

/** iPhone/iPad in Safari, aber nicht als Home-Bildschirm-App gestartet. */
function shouldShowInstallHint(): boolean {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;
  let dismissed = false;
  try {
    dismissed = localStorage.getItem(HINT_KEY) === '1';
  } catch {
    /* privater Modus – Hinweis einfach zeigen */
  }
  return ios && !standalone && !dismissed;
}

function InstallHint() {
  const [show, setShow] = useState(shouldShowInstallHint);
  if (!show) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(HINT_KEY, '1');
    } catch {
      /* egal */
    }
    setShow(false);
  };
  return (
    <section class="card hint-card" data-testid="install-hint">
      <b>Tipp: Als App installieren</b>
      <p>
        Tippe unten auf <span aria-label="Teilen">Teilen ⬆︎</span> und dann auf <b>„Zum Home-Bildschirm“</b>. So startet die App im Vollbild,
        funktioniert offline – und Safari löscht deinen Lernstand nicht, wenn du einmal länger nicht lernst.
      </p>
      <button class="link" data-testid="install-hint-dismiss" onClick={dismiss}>
        Ausblenden
      </button>
    </section>
  );
}

export function Home() {
  const { data, modules, go } = useApp();
  const day = today();
  const all = modules.flatMap((m) => m.words);
  const due = all.filter((w) => isDue(data.progress[w.id], day)).length;
  const learned = all.filter((w) => isLearned(data.progress[w.id])).length;

  return (
    <main>
      <Header title="Vokabeltrainer" />
      <InstallHint />
      <section class="stats">
        <div class="stat" data-testid="stat-due">
          <b>{due}</b>
          <span>heute fällig</span>
        </div>
        <div class="stat" data-testid="stat-learned">
          <b>{learned}</b>
          <span>gelernt</span>
        </div>
        <div class="stat" data-testid="stat-streak">
          <b>{streak(data.stats, day)}</b>
          <span>Tage in Folge</span>
        </div>
      </section>

      <h2>Module</h2>
      {modules.map((m) => {
        const seen = m.words.filter((w) => data.progress[w.id]?.lastSeen).length;
        const done = m.words.filter((w) => isLearned(data.progress[w.id])).length;
        return (
          <button class="card module" data-testid={`module-${m.id}`} key={m.id} onClick={() => go({ name: 'module', moduleId: m.id })}>
            <span class="module-title">{m.title}</span>
            <span class="muted" data-testid={`module-${m.id}-summary`}>
              {m.words.length} Wörter · {seen} geübt · {done} gelernt
            </span>
            <Bar value={done} max={m.words.length} />
          </button>
        );
      })}
      <button class="card" data-testid="nav-stats" onClick={() => go({ name: 'stats' })}>
        Statistik &amp; Testergebnisse ›
      </button>
      <p class="credit">Wortliste: Marcin Perliński, „Niemiecki – 1000 słów“</p>
    </main>
  );
}

function Bar({ value, max }: { value: number; max: number }) {
  return (
    <span class="bar" aria-hidden="true">
      <span style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
    </span>
  );
}

export function ModuleView({ moduleId }: { moduleId: string }) {
  const { data, modules, go } = useApp();
  const mod = modules.find((m) => m.id === moduleId)!;
  const day = today();
  const [selected, setSelected] = useState<string[]>([]);
  const [onlyDifficult, setOnlyDifficult] = useState(false);
  const [onlyDue, setOnlyDue] = useState(false);

  const cats = categories(mod.words);
  const toggle = (l: string) => setSelected((s) => (s.includes(l) ? s.filter((x) => x !== l) : [...s, l].sort()));
  const count = filterWords(mod.words, data.progress, { letters: selected, onlyDifficult, onlyDue }, day).length;
  const difficultCount = mod.words.filter((w) => isDifficult(data.progress[w.id])).length;
  const dueCount = mod.words.filter((w) => isDue(data.progress[w.id], day)).length;

  return (
    <main>
      <Header title={mod.title} back={{ name: 'home' }} />
      <div class="row between">
        <h2>Kategorien</h2>
        <button class="link" data-testid="select-all" onClick={() => setSelected(selected.length ? [] : cats.map((c) => c.letter))}>
          {selected.length ? 'Keine' : 'Alle'}
        </button>
      </div>
      <div class="letters">
        {cats.map(({ letter, count: n }) => {
          const words = mod.words.filter((w) => w.letter === letter);
          const done = words.filter((w) => isLearned(data.progress[w.id])).length;
          const on = selected.includes(letter);
          return (
            <button
              key={letter}
              class={`letter${on ? ' on' : ''}`}
              aria-pressed={on}
              data-testid={`letter-${letter}`}
              onClick={() => toggle(letter)}
            >
              <b>{letter}</b>
              <small>
                {done}/{n}
              </small>
              <Bar value={done} max={n} />
            </button>
          );
        })}
      </div>
      <p class="muted">{selected.length ? `Ausgewählt: ${selected.join(', ')}` : 'Keine Auswahl = alle Kategorien'}</p>

      <label class="check">
        <input type="checkbox" data-testid="only-difficult" checked={onlyDifficult} onChange={(e) => setOnlyDifficult(e.currentTarget.checked)} />
        Nur schwierige Wörter ★ ({difficultCount})
      </label>
      <label class="check">
        <input type="checkbox" data-testid="only-due" checked={onlyDue} onChange={(e) => setOnlyDue(e.currentTarget.checked)} />
        Nur heute fällige ({dueCount})
      </label>

      <div class="actions">
        <button
          class="primary"
          data-testid="start-learn"
          disabled={!count}
          onClick={() => go({ name: 'learn', moduleId, letters: selected, onlyDifficult, onlyDue })}
        >
          Lernen ({count} Wörter)
        </button>
        <button
          data-testid="start-test"
          disabled={!count}
          onClick={() => go({ name: 'test', moduleId, letters: selected, onlyDifficult })}
        >
          Test schreiben ({Math.min(count, MAX_TEST_SIZE)} Fragen)
        </button>
        <button class="link" data-testid="open-words" onClick={() => go({ name: 'words', moduleId })}>
          Wortliste ansehen &amp; bearbeiten
        </button>
      </div>
    </main>
  );
}

function Choice<T extends string | number>(props: {
  label: string;
  value: T;
  options: [T, string][];
  onChange(v: T): void;
  testid: string;
}) {
  return (
    <fieldset class="choice" data-testid={props.testid}>
      <legend>{props.label}</legend>
      <div class="segmented">
        {props.options.map(([v, text]) => (
          <button key={String(v)} class={v === props.value ? 'on' : ''} aria-pressed={v === props.value} onClick={() => props.onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function SettingsView() {
  const { data, updateSettings } = useApp();
  const s = data.settings;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => updateSettings({ ...s, [k]: v });

  return (
    <main>
      <Header title="Einstellungen" back={{ name: 'home' }} />
      <Choice<Direction>
        label="Abfragerichtung"
        testid="set-direction"
        value={s.direction}
        options={[
          ['de-pl', 'Deutsch → Polnisch'],
          ['pl-de', 'Polnisch → Deutsch'],
          ['mixed', 'Gemischt'],
        ]}
        onChange={(v) => set('direction', v)}
      />
      <Choice<Settings['learnMode']>
        label="Lernmodus"
        testid="set-learnmode"
        value={s.learnMode}
        options={[
          ['write', 'Schreiben'],
          ['flip', 'Karteikarte'],
        ]}
        onChange={(v) => set('learnMode', v)}
      />
      <Choice<number>
        label="Wörter pro Runde"
        testid="set-size"
        value={s.sessionSize}
        options={[10, 20, 30, 50].map((n) => [n, String(n)] as [number, string])}
        onChange={(v) => set('sessionSize', v)}
      />
      <label class="check">
        <input type="checkbox" data-testid="set-article" checked={s.articleRequired} onChange={(e) => set('articleRequired', e.currentTarget.checked)} />
        Artikel (der/die/das) muss mitgeschrieben werden
      </label>
      <label class="check">
        <input
          type="checkbox"
          data-testid="set-diacritics"
          checked={s.diacriticsLenientInTest}
          onChange={(e) => set('diacriticsLenientInTest', e.currentTarget.checked)}
        />
        Im Test: fehlende polnische Sonderzeichen (ą, ł, ż …) als richtig zählen
      </label>
      <label class="check">
        <input type="checkbox" data-testid="set-audio" checked={s.audioAuto} onChange={(e) => set('audioAuto', e.currentTarget.checked)} />
        Wörter beim Lernen automatisch vorlesen
      </label>
      <BackupSection />
      <p class="credit">
        Wortliste: Marcin Perliński, „Niemiecki – 1000 słów“ (2015), kostenlose nicht-kommerzielle Nutzung. Alle Lerndaten bleiben nur auf diesem Gerät.
      </p>
    </main>
  );
}
