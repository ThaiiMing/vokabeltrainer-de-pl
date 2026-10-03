import { useState } from 'preact/hooks';
import { categories, scorePercent } from '../logic/session';
import { isDifficult, isDue, isLearned, isNew, today } from '../logic/srs';
import { BackupError, exportBackup, exportCorrections, streak } from '../logic/storage';
import { Header, useApp, useT } from './App';
import { formatDay } from './i18n';

export function StatsView() {
  const { data, modules } = useApp();
  const t = useT();
  const day = today();
  const words = modules.flatMap((m) => m.words);
  const boxes = [1, 2, 3, 4, 5].map((b) => words.filter((w) => !isNew(data.progress[w.id]) && data.progress[w.id].box === b).length);
  const fresh = words.filter((w) => isNew(data.progress[w.id])).length;
  const tests = [...data.stats.testResults].reverse().slice(0, 10);

  return (
    <main>
      <Header title={t.stats.title} back={{ name: 'home' }} />
      <section class="stats">
        <div class="stat">
          <b data-testid="stats-streak">{streak(data.stats, day)}</b>
          <span>{t.stats.streak}</span>
        </div>
        <div class="stat">
          <b>{data.stats.activeDays.length}</b>
          <span>{t.stats.totalDays}</span>
        </div>
        <div class="stat">
          <b>{words.filter((w) => isDifficult(data.progress[w.id])).length}</b>
          <span>{t.stats.difficult}</span>
        </div>
      </section>

      <h2>{t.stats.boxes}</h2>
      <div class="boxes" data-testid="boxes">
        <div>
          <b>{fresh}</b>
          <small>{t.stats.fresh}</small>
        </div>
        {boxes.map((n, i) => (
          <div key={i}>
            <b>{n}</b>
            <small>{t.stats.box(i + 1)}</small>
          </div>
        ))}
      </div>
      <p class="muted">
        {t.stats.dueLine(words.filter((w) => isDue(data.progress[w.id], day)).length)}
      </p>

      {modules.map((m) => (
        <section key={m.id}>
          <h2>{m.title}</h2>
          <table class="table">
            <thead>
              <tr>
                <th>{t.stats.category}</th>
                <th>{t.stats.learned}</th>
                <th>{t.stats.practised}</th>
              </tr>
            </thead>
            <tbody>
              {categories(m.words).map(({ letter, count }) => {
                const ws = m.words.filter((w) => w.letter === letter);
                return (
                  <tr key={letter}>
                    <td>{letter}</td>
                    <td>
                      {ws.filter((w) => isLearned(data.progress[w.id])).length}/{count}
                    </td>
                    <td>{ws.filter((w) => !isNew(data.progress[w.id])).length}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}

      <h2>{t.stats.lastTests}</h2>
      {tests.length ? (
        <table class="table" data-testid="test-history">
          <tbody>
            {tests.map((r, i) => (
              <tr key={i}>
                <td>{formatDay(r.date, data.settings.uiLang)}</td>
                <td>{r.letters.length ? r.letters.join(', ') : t.stats.all}</td>
                <td>
                  {r.correct}/{r.total}
                </td>
                <td>
                  <b>{scorePercent(r.correct, r.total)} %</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p class="muted">{t.stats.noTests}</p>
      )}
    </main>
  );
}

/** Datei speichern: auf dem iPhone über „Teilen“ (→ In Dateien sichern), sonst als Download. */
async function saveFile(name: string, json: string) {
  const file = new File([json], name, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?(d: ShareData): boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: name });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BackupSection() {
  const { data, modules, importJson } = useApp();
  const t = useT();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const day = today();

  const onImport = async (file?: File) => {
    if (!file) return;
    if (!confirm(t.backup.confirm)) return;
    try {
      await importJson(await file.text());
      setMessage({ ok: true, text: t.backup.loaded });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof BackupError ? t.backup.errors[e.code] : (e as Error).message });
    }
  };

  return (
    <section class="backup">
      <h2>{t.backup.title}</h2>
      <p class="muted">{t.backup.info}</p>
      <div class="actions">
        <button data-testid="export-backup" onClick={() => saveFile(`vokabeln-backup-${day}.json`, exportBackup(data))}>
          {t.backup.save}
        </button>
        <label class="button" data-testid="import-label">
          {t.backup.load}
          <input
            type="file"
            accept="application/json,.json"
            data-testid="import-backup"
            hidden
            onChange={(e) => {
              onImport(e.currentTarget.files?.[0]);
              e.currentTarget.value = '';
            }}
          />
        </label>
        <button
          data-testid="export-corrections"
          disabled={!Object.keys(data.corrections).length}
          onClick={() => saveFile(`vokabeln-korrekturen-${day}.json`, exportCorrections(data.corrections, modules.flatMap((m) => m.words)))}
        >
          {t.backup.exportCorrections(Object.keys(data.corrections).length)}
        </button>
      </div>
      {message && (
        <p class={message.ok ? 'good-text' : 'bad-text'} role="status" data-testid="backup-message">
          {message.text}
        </p>
      )}
    </section>
  );
}
