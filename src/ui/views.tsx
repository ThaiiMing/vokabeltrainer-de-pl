import { useState } from 'preact/hooks';
import { categories, filterWords } from '../logic/session';
import { isDifficult, isDue, isLearned, today } from '../logic/srs';
import { streak } from '../logic/storage';
import type { Direction, Settings, UiLang } from '../logic/types';
import { Header, useApp, useT } from './App';
import { BackupSection } from './extras';
import { STRINGS, UI_LANGS } from './i18n';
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
  const t = useT();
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
      <b>{t.install.title}</b>
      <p>
        {t.install.tap}
        <span>{t.install.share}</span>
        {t.install.then}
        <b>{t.install.addHome}</b>
        {t.install.why}
      </p>
      <button class="link" data-testid="install-hint-dismiss" onClick={dismiss}>
        {t.install.dismiss}
      </button>
    </section>
  );
}

export function Home() {
  const { data, modules, go } = useApp();
  const t = useT();
  const day = today();
  const all = modules.flatMap((m) => m.words);
  const due = all.filter((w) => isDue(data.progress[w.id], day)).length;
  const learned = all.filter((w) => isLearned(data.progress[w.id])).length;

  return (
    <main>
      <Header title={t.home.title} />
      <InstallHint />
      <section class="stats">
        <div class="stat" data-testid="stat-due">
          <b>{due}</b>
          <span>{t.home.due}</span>
        </div>
        <div class="stat" data-testid="stat-learned">
          <b>{learned}</b>
          <span>{t.home.learned}</span>
        </div>
        <div class="stat" data-testid="stat-streak">
          <b>{streak(data.stats, day)}</b>
          <span>{t.home.streak}</span>
        </div>
      </section>

      <h2>{t.home.modules}</h2>
      {modules.map((m) => {
        const seen = m.words.filter((w) => data.progress[w.id]?.lastSeen).length;
        const done = m.words.filter((w) => isLearned(data.progress[w.id])).length;
        return (
          <button class="card module" data-testid={`module-${m.id}`} key={m.id} onClick={() => go({ name: 'module', moduleId: m.id })}>
            <span class="module-title">{m.title}</span>
            <span class="muted" data-testid={`module-${m.id}-summary`}>
              {t.home.summary(m.words.length, seen, done)}
            </span>
            <Bar value={done} max={m.words.length} />
          </button>
        );
      })}
      <button class="card" data-testid="nav-stats" onClick={() => go({ name: 'stats' })}>
        {t.home.stats}
      </button>
      <p class="credit">{t.credit}</p>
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
  const t = useT();
  const mod = modules.find((m) => m.id === moduleId)!;
  const day = today();
  const [selected, setSelected] = useState<string[]>([]);
  const [onlyDifficult, setOnlyDifficult] = useState(false);
  const [onlyDue, setOnlyDue] = useState(false);

  const cats = categories(mod.words);
  // Themen-Module haben Namen statt Buchstaben als Kategorie → breitere Kacheln
  const hasTopicNames = cats.some((c) => c.letter.length > 1);
  const toggle = (l: string) => setSelected((s) => (s.includes(l) ? s.filter((x) => x !== l) : [...s, l].sort()));
  const count = filterWords(mod.words, data.progress, { letters: selected, onlyDifficult, onlyDue }, day).length;
  const difficultCount = mod.words.filter((w) => isDifficult(data.progress[w.id])).length;
  const dueCount = mod.words.filter((w) => isDue(data.progress[w.id], day)).length;

  return (
    <main>
      <Header title={mod.title} back={{ name: 'home' }} />
      <div class="row between">
        <h2>{t.module.categories}</h2>
        <button class="link" data-testid="select-all" onClick={() => setSelected(selected.length ? [] : cats.map((c) => c.letter))}>
          {selected.length ? t.module.none : t.module.all}
        </button>
      </div>
      <div class={`letters${hasTopicNames ? ' topics' : ''}`}>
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
              <b lang={hasTopicNames ? 'de' : undefined}>{letter}</b>
              <small>
                {done}/{n}
              </small>
              <Bar value={done} max={n} />
            </button>
          );
        })}
      </div>
      <p class="muted">{selected.length ? t.module.selected(selected.join(', ')) : t.module.noSelection}</p>

      <label class="check">
        <input type="checkbox" data-testid="only-difficult" checked={onlyDifficult} onChange={(e) => setOnlyDifficult(e.currentTarget.checked)} />
        {t.module.onlyDifficult(difficultCount)}
      </label>
      <label class="check">
        <input type="checkbox" data-testid="only-due" checked={onlyDue} onChange={(e) => setOnlyDue(e.currentTarget.checked)} />
        {t.module.onlyDue(dueCount)}
      </label>

      <div class="actions">
        <button
          class="primary"
          data-testid="start-learn"
          disabled={!count}
          onClick={() => go({ name: 'learn', moduleId, letters: selected, onlyDifficult, onlyDue })}
        >
          {t.module.learn(count)}
        </button>
        <button data-testid="start-test" disabled={!count} onClick={() => go({ name: 'test', moduleId, letters: selected, onlyDifficult })}>
          {t.module.test(Math.min(count, MAX_TEST_SIZE))}
        </button>
        <button class="link" data-testid="open-words" onClick={() => go({ name: 'words', moduleId })}>
          {t.module.wordList}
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
  const t = useT();
  const s = data.settings;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => updateSettings({ ...s, [k]: v });

  return (
    <main>
      <Header title={t.set.title} back={{ name: 'home' }} />
      <Choice<UiLang>
        label={t.set.uiLang}
        testid="set-uilang"
        value={s.uiLang}
        options={UI_LANGS.map((l) => [l, STRINGS[l].langLabel] as [UiLang, string])}
        onChange={(v) => set('uiLang', v)}
      />
      <Choice<Direction>
        label={t.set.direction}
        testid="set-direction"
        value={s.direction}
        options={[
          ['de-pl', t.set.dePl],
          ['pl-de', t.set.plDe],
          ['mixed', t.set.mixed],
        ]}
        onChange={(v) => set('direction', v)}
      />
      <Choice<Settings['learnMode']>
        label={t.set.learnMode}
        testid="set-learnmode"
        value={s.learnMode}
        options={[
          ['write', t.set.write],
          ['flip', t.set.flip],
        ]}
        onChange={(v) => set('learnMode', v)}
      />
      <Choice<number>
        label={t.set.size}
        testid="set-size"
        value={s.sessionSize}
        options={[10, 20, 30, 50].map((n) => [n, String(n)] as [number, string])}
        onChange={(v) => set('sessionSize', v)}
      />
      <label class="check">
        <input type="checkbox" data-testid="set-article" checked={s.articleRequired} onChange={(e) => set('articleRequired', e.currentTarget.checked)} />
        {t.set.article}
      </label>
      <label class="check">
        <input
          type="checkbox"
          data-testid="set-diacritics"
          checked={s.diacriticsLenientInTest}
          onChange={(e) => set('diacriticsLenientInTest', e.currentTarget.checked)}
        />
        {t.set.diacritics}
      </label>
      <label class="check">
        <input type="checkbox" data-testid="set-audio" checked={s.audioAuto} onChange={(e) => set('audioAuto', e.currentTarget.checked)} />
        {t.set.audio}
      </label>
      <BackupSection />
      <p class="credit">{t.set.credit}</p>
    </main>
  );
}
