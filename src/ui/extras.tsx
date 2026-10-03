import { useState } from 'preact/hooks';
import { categories, scorePercent } from '../logic/session';
import { isDifficult, isDue, isLearned, isNew, today } from '../logic/srs';
import { exportBackup, exportCorrections, streak } from '../logic/storage';
import { Header, useApp } from './App';

export function StatsView() {
  const { data, modules } = useApp();
  const day = today();
  const words = modules.flatMap((m) => m.words);
  const boxes = [1, 2, 3, 4, 5].map((b) => words.filter((w) => !isNew(data.progress[w.id]) && data.progress[w.id].box === b).length);
  const fresh = words.filter((w) => isNew(data.progress[w.id])).length;
  const tests = [...data.stats.testResults].reverse().slice(0, 10);

  return (
    <main>
      <Header title="Statistik" back={{ name: 'home' }} />
      <section class="stats">
        <div class="stat">
          <b data-testid="stats-streak">{streak(data.stats, day)}</b>
          <span>Tage in Folge</span>
        </div>
        <div class="stat">
          <b>{data.stats.activeDays.length}</b>
          <span>Lerntage gesamt</span>
        </div>
        <div class="stat">
          <b>{words.filter((w) => isDifficult(data.progress[w.id])).length}</b>
          <span>schwierig ★</span>
        </div>
      </section>

      <h2>Lernfächer</h2>
      <div class="boxes" data-testid="boxes">
        <div>
          <b>{fresh}</b>
          <small>neu</small>
        </div>
        {boxes.map((n, i) => (
          <div key={i}>
            <b>{n}</b>
            <small>Fach {i + 1}</small>
          </div>
        ))}
      </div>
      <p class="muted">
        Heute fällig: {words.filter((w) => isDue(data.progress[w.id], day)).length} · Ab Fach 3 gilt ein Wort als gelernt.
      </p>

      {modules.map((m) => (
        <section key={m.id}>
          <h2>{m.title}</h2>
          <table class="table">
            <thead>
              <tr>
                <th>Kategorie</th>
                <th>gelernt</th>
                <th>geübt</th>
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

      <h2>Letzte Tests</h2>
      {tests.length ? (
        <table class="table" data-testid="test-history">
          <tbody>
            {tests.map((t, i) => (
              <tr key={i}>
                <td>{t.date.split('-').reverse().join('.')}</td>
                <td>{t.letters.length ? t.letters.join(', ') : 'alle'}</td>
                <td>
                  {t.correct}/{t.total}
                </td>
                <td>
                  <b>{scorePercent(t.correct, t.total)} %</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p class="muted">Noch keine Tests geschrieben.</p>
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
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const day = today();

  const onImport = async (file?: File) => {
    if (!file) return;
    if (!confirm('Backup laden? Der aktuelle Lernstand auf diesem Gerät wird dabei ersetzt.')) return;
    try {
      await importJson(await file.text());
      setMessage({ ok: true, text: 'Backup geladen.' });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  };

  return (
    <section class="backup">
      <h2>Daten sichern</h2>
      <p class="muted">
        Dein Lernstand liegt nur auf diesem Gerät. Sichere ihn ab und zu als Datei (z. B. in „Dateien“ oder iCloud), damit nichts verloren geht.
      </p>
      <div class="actions">
        <button data-testid="export-backup" onClick={() => saveFile(`vokabeln-backup-${day}.json`, exportBackup(data))}>
          Backup speichern
        </button>
        <label class="button" data-testid="import-label">
          Backup laden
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
          Korrekturen exportieren ({Object.keys(data.corrections).length})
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
