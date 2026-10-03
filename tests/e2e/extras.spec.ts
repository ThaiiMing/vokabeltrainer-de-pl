import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { currentAnswer, readDb, start, words } from './helpers';

test.use({ serviceWorkers: 'block' });

test('Test einer Kategorie: Ergebnis, Korrektur, Verlauf in der Statistik', async ({ page }) => {
  await start(page, 'C', 'test');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Test 1/3');
  // Im Test gibt es keine Karteikarte, nur Schreiben, und kein Feedback zwischendurch
  await expect(page.getByTestId('flip')).toHaveCount(0);
  const wrong = await currentAnswer(page);
  await page.getByTestId('answer-input').fill('keine Ahnung');
  await page.getByTestId('check').click();
  await expect(page.getByTestId('feedback')).toHaveCount(0);
  for (let i = 0; i < 2; i++) {
    await page.getByTestId('answer-input').fill((await currentAnswer(page)).answer);
    await page.getByTestId('check').click();
  }
  await expect(page.getByTestId('test-percent')).toHaveText('67 %');
  const first = page.getByTestId('result-item').first();
  await expect(first).toHaveAttribute('data-verdict', 'wrong');
  await expect(first).toContainText('keine Ahnung');

  await first.getByTestId('flip-result').click();
  await expect(page.getByTestId('test-percent')).toHaveText('100 %');
  await expect(first).toContainText('Korrigiert');
  await expect
    .poll(async () => (await readDb<{ testResults: { correct: number }[] }>(page, 'stats'))?.testResults?.[0]?.correct)
    .toBe(3);
  const corrections = await readDb<Record<string, { addDe: string[]; addPl: string[] }>>(page, 'corrections');
  expect(corrections[wrong.id][wrong.lang === 'de' ? 'addDe' : 'addPl']).toEqual(['keine Ahnung']);

  await page.getByTestId('back').click();
  await page.getByTestId('back').click();
  await page.getByTestId('nav-stats').click();
  await expect(page.getByTestId('test-history')).toContainText('3/3');
  await expect(page.getByTestId('test-history')).toContainText('100 %');
});

test('Test: Tippfehler zählt im Test als falsch', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('set-direction').getByRole('button', { name: 'Polnisch → Deutsch' }).click();
  await page.getByTestId('back').click();
  await start(page, 'C', 'test');
  let typoDone = false;
  for (let i = 0; i < 3; i++) {
    const { answer } = await currentAnswer(page);
    // Bei genau einem Wort mit ≥ 5 Buchstaben (ohne Artikel) den letzten Buchstaben weglassen → 1 Tippfehler
    const long = answer.replace(/^(der|die|das) /, '').length >= 5;
    const typo = long && !typoDone;
    typoDone ||= typo;
    await page.getByTestId('answer-input').fill(typo ? answer.slice(0, -1) : answer);
    await page.getByTestId('check').click();
  }
  await expect(page.getByTestId('test-percent')).toHaveText('67 %');
  await expect(page.getByTestId('result-item').first()).toContainText('Kleiner Tippfehler');
});

test('Test wiederholen startet einen neuen Test', async ({ page }) => {
  await start(page, 'C', 'test');
  for (let i = 0; i < 3; i++) {
    await page.getByTestId('answer-input').fill('x');
    await page.getByTestId('check').click();
  }
  await expect(page.getByTestId('test-percent')).toHaveText('0 %');
  await page.getByTestId('test-again').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Test 1/3');
});

test('Wortliste: Suche ohne Sonderzeichen, Antwort hinzufügen und wieder entfernen', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('module-a1').click();
  await page.getByTestId('open-words').click();
  await expect(page.getByTestId('word-count')).toHaveText('1000 Wörter');
  await page.getByTestId('search').fill('wieczor');
  await expect(page.getByTestId('word-row').first()).toContainText('der Abend');
  await page.getByTestId('word-row').first().getByRole('button').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nr. 1');
  await expect(page.getByTestId('word-progress')).toHaveText('Noch nicht geübt');

  await page.getByTestId('add-pl').fill('wieczorek');
  await page.getByTestId('add-pl-submit').click();
  await expect(page.getByTestId('editor-pl').getByTestId('added-answer')).toContainText('wieczorek');
  const id = words[0].id;
  await expect.poll(async () => (await readDb<Record<string, { addPl: string[] }>>(page, 'corrections'))?.[id]?.addPl).toEqual(['wieczorek']);

  await page.getByTestId('editor-pl').getByRole('button', { name: 'Entfernen' }).click();
  await expect(page.getByTestId('editor-pl').getByTestId('added-answer')).toHaveCount(0);

  await page.getByTestId('editor-de').getByRole('button', { name: 'Nicht zulassen' }).click();
  await expect(page.getByTestId('editor-de').getByRole('button', { name: 'Wieder zulassen' })).toBeVisible();
});

test('Backup speichern und auf einem „neuen Gerät“ wieder laden', async ({ page, browser }, info) => {
  // Etwas lernen, damit es etwas zu sichern gibt
  await start(page, 'A');
  const { id, answer } = await currentAnswer(page);
  await page.getByTestId('answer-input').fill(answer);
  await page.getByTestId('check').click();
  await expect.poll(async () => (await readDb<Record<string, unknown>>(page, 'progress'))?.[id]).toBeTruthy();

  await page.goto('/');
  await page.getByTestId('nav-settings').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-backup').click()]);
  expect(download.suggestedFilename()).toMatch(/^vokabeln-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const file = info.outputPath('backup.json');
  await download.saveAs(file);
  const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  expect(backup.app).toBe('vokabel-app');
  expect(backup.progress[id].box).toBe(2);

  // Neues Gerät simulieren: frisches Browserprofil ohne Daten, dann Backup einspielen
  const fresh = await (await browser.newContext({ ...info.project.use, serviceWorkers: 'block' })).newPage();
  await fresh.goto('/');
  await expect(fresh.getByTestId('module-a1-summary')).toContainText('0 geübt');
  await fresh.getByTestId('nav-settings').click();
  fresh.once('dialog', (d) => d.accept());
  await fresh.getByTestId('import-backup').setInputFiles(file);
  await expect(fresh.getByTestId('backup-message')).toHaveText('Backup geladen.');
  await fresh.getByTestId('back').click();
  await expect(fresh.getByTestId('module-a1-summary')).toContainText('1 geübt');
  await fresh.reload();
  await expect(fresh.getByTestId('module-a1-summary')).toContainText('1 geübt');
});

test('Ungültiges Backup wird mit Meldung abgelehnt', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-settings').click();
  page.once('dialog', (d) => d.accept());
  await page.getByTestId('import-backup').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"foo":1}') });
  await expect(page.getByTestId('backup-message')).toHaveText('Die Datei ist kein Backup dieser App.');
});

test('Vorlesen: Knopf und automatisches Vorlesen nutzen die richtige Sprache', async ({ page }) => {
  await page.addInitScript(() => {
    const spoken: string[] = [];
    (window as unknown as { __spoken: string[] }).__spoken = spoken;
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: { speak: (u: SpeechSynthesisUtterance) => spoken.push(`${u.lang}:${u.text}`), cancel: () => {} },
    });
    // WebKit unter Windows hat keine Sprachausgabe → Utterance nachbilden
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      configurable: true,
      value: class { lang = ''; rate = 1; constructor(public text: string) {} },
    });
  });
  await page.goto('/');
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('set-direction').getByRole('button', { name: 'Deutsch → Polnisch' }).click();
  await page.getByTestId('set-audio').check();
  await page.getByTestId('back').click();
  await start(page, 'A');
  const { id } = await currentAnswer(page);
  const w = words.find((x) => x.id === id)!;
  const spoken = () => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);
  await expect.poll(spoken).toEqual([`de-DE:${w.acceptDe[0]}`]);
  await page.getByTestId('prompt').getByTestId('speak-de').click();
  await expect.poll(async () => (await spoken()).length).toBe(2);
});
