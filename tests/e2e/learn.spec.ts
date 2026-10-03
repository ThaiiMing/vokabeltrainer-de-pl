import { expect, test } from '@playwright/test';
import { currentAnswer, readDb, start as openLetter } from './helpers';

test.use({ serviceWorkers: 'block' });

test('Startseite zeigt Modul und Statistik', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('module-a1')).toContainText('Deutsch A1');
  await expect(page.getByTestId('module-a1-summary')).toContainText('1000 words · 0 practised');
  await expect(page.getByTestId('stat-streak')).toContainText('0');
  await expect(page.getByText('Word list: Marcin Perliński')).toBeVisible();
});

test('Kategorien sind alphabetisch und auswählbar', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('module-a1').click();
  const letters = await page.locator('[data-testid^="letter-"] b').allTextContents();
  expect(letters).toEqual([...letters].sort());
  expect(letters).toHaveLength(23);
  await page.getByTestId('letter-C').click();
  await expect(page.getByTestId('letter-C')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('start-learn')).toHaveText('Learn (3 words)');
  await page.getByTestId('letter-A').click();
  await expect(page.getByTestId('start-learn')).toHaveText('Learn (59 words)');
});

test('Schreiben: richtige Antwort wird erkannt, Details werden gezeigt', async ({ page }) => {
  await openLetter(page);
  const { answer } = await currentAnswer(page);
  await page.getByTestId('answer-input').fill(answer);
  await page.getByTestId('check').click();
  await expect(page.getByTestId('verdict')).toHaveText('Correct');
  await expect(page.getByTestId('details')).toBeVisible();
  await page.getByTestId('next').click();
  await expect(page.getByTestId('answer-input')).toHaveValue('');
});

test('Zeichenleiste fügt Sonderzeichen ein', async ({ page }) => {
  await openLetter(page);
  const input = page.getByTestId('answer-input');
  await input.fill('x');
  await page.getByTestId('charbar').getByRole('button').first().click();
  await expect(input).toHaveValue(/^x[äą]$/);
});

test('Fehlbewertung korrigieren: wird gespeichert und bleibt nach Neuladen', async ({ page }) => {
  await openLetter(page);
  const { id, lang } = await currentAnswer(page);
  await page.getByTestId('answer-input').fill('meinsynonym');
  await page.getByTestId('check').click();
  await expect(page.getByTestId('verdict')).toHaveText('Wrong');
  await page.getByTestId('correct-verdict').click();
  await expect(page.getByTestId('verdict')).toHaveText('Correct');
  await expect(page.getByTestId('corrected')).toBeVisible();
  await expect(page.getByTestId('expected')).toContainText('meinsynonym');

  // Erst neu laden, wenn das Speichern abgeschlossen ist
  await expect
    .poll(async () => (await readDb<Record<string, { box: number }>>(page, 'progress'))?.[id]?.box)
    .toBe(2);
  await page.reload();
  const corrections = await readDb<Record<string, { addDe: string[]; addPl: string[] }>>(page, 'corrections');
  expect(corrections[id][lang === 'de' ? 'addDe' : 'addPl']).toEqual(['meinsynonym']);
  const progress = await readDb<Record<string, { box: number; correct: number; wrong: number }>>(page, 'progress');
  expect(progress[id]).toMatchObject({ box: 2, correct: 1, wrong: 0 });
  await expect(page.getByTestId('module-a1-summary')).toContainText('1 practised');
  await expect(page.getByTestId('stat-streak')).toContainText('1');
});

test('"War doch falsch" sperrt eine falsch akzeptierte Antwort', async ({ page }) => {
  await openLetter(page);
  const { id, lang, answer } = await currentAnswer(page);
  await page.getByTestId('answer-input').fill(answer);
  await page.getByTestId('check').click();
  await page.getByTestId('correct-verdict').click();
  await expect(page.getByTestId('verdict')).toHaveText('Wrong');
  const corrections = await readDb<Record<string, { blockDe: string[]; blockPl: string[] }>>(page, 'corrections');
  expect(corrections[id][lang === 'de' ? 'blockDe' : 'blockPl']).toEqual([answer]);
});

test('Karteikarte: umdrehen und selbst bewerten', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('set-learnmode').getByRole('button', { name: 'Flashcard' }).click();
  await page.getByTestId('back').click();
  await openLetter(page);
  await expect(page.getByTestId('answer-input')).toHaveCount(0);
  await page.getByTestId('flip').click();
  await expect(page.getByTestId('details')).toBeVisible();
  await page.getByTestId('known').click();
  await expect(page.getByTestId('verdict')).toHaveText('Knew it');
  await page.getByTestId('correct-verdict').click();
  await expect(page.getByTestId('verdict')).toHaveText('Didn’t know');
});

test('Richtung einstellbar: nur Deutsch → Polnisch', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('set-direction').getByRole('button', { name: 'German → Polish' }).click();
  await page.getByTestId('back').click();
  await openLetter(page);
  for (let i = 0; i < 5; i++) {
    await expect(page.getByTestId('prompt')).toHaveAttribute('data-ask', 'de');
    await page.getByTestId('answer-input').fill((await currentAnswer(page)).answer);
    await page.getByTestId('check').click();
    await page.getByTestId('next').click();
  }
});

test('Schwierig markieren ★ und gezielt üben', async ({ page }) => {
  await openLetter(page);
  const { id } = await currentAnswer(page);
  await page.getByTestId('star').click();
  await expect(page.getByTestId('star')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('back').click();
  await expect(page.getByText('Only difficult words ★ (1)')).toBeVisible();
  await page.getByTestId('only-difficult').check();
  await expect(page.getByTestId('start-learn')).toHaveText('Learn (1 word)');
  await page.getByTestId('start-learn').click();
  await expect(page.getByTestId('prompt')).toHaveAttribute('data-word-id', id);
});

test('Ganze Runde: falsche Karte kommt wieder, Zusammenfassung am Ende', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('set-size').getByRole('button', { name: '10', exact: true }).click();
  await page.getByTestId('back').click();
  await openLetter(page, 'B');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Learn 1/10');
  const first = await currentAnswer(page);
  await page.getByTestId('answer-input').fill('völlig falsch');
  await page.getByTestId('check').click();
  await page.getByTestId('next').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Learn 2/11');
  for (let i = 0; i < 10; i++) {
    const { id, answer } = await currentAnswer(page);
    if (i === 3) expect(id).toBe(first.id); // nach 3 Karten wieder dran
    await page.getByTestId('answer-input').fill(answer);
    await page.getByTestId('check').click();
    await page.getByTestId('next').click();
  }
  await expect(page.getByTestId('summary')).toContainText('10 of 11 known');
});

test('Installations-Hinweis in Safari, ausblendbar und bleibt aus', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('install-hint')).toContainText('Add to Home Screen');
  await page.getByTestId('install-hint-dismiss').click();
  await expect(page.getByTestId('install-hint')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('module-a1')).toBeVisible();
  await expect(page.getByTestId('install-hint')).toHaveCount(0);
});

test('Kein Installations-Hinweis, wenn als Home-Bildschirm-App gestartet', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  await page.goto('/');
  await expect(page.getByTestId('module-a1')).toBeVisible();
  await expect(page.getByTestId('install-hint')).toHaveCount(0);
});

test('Oberflächensprache: Standard Englisch, umschaltbar auf Polnisch und bleibt gespeichert', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Vocabulary Trainer');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByTestId('nav-settings').click();
  await expect(page.getByTestId('set-uilang').getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('set-uilang').getByRole('button', { name: 'Polski' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ustawienia');
  await expect(page.getByTestId('export-backup')).toHaveText('Zapisz kopię');

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trener słówek');
  await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
  await expect(page.getByTestId('module-a1-summary')).toContainText('1000 słów');
  await page.getByTestId('module-a1').click();
  await page.getByTestId('letter-C').click();
  await expect(page.getByTestId('start-learn')).toHaveText('Ucz się (3 słowa)');
  await expect(page.getByTestId('start-test')).toHaveText('Napisz test (3 pytania)');
  await page.getByTestId('start-learn').click();
  await page.getByTestId('answer-input').fill('zzz');
  await page.getByTestId('check').click();
  await expect(page.getByTestId('verdict')).toHaveText('Źle');
  await expect(page.getByTestId('correct-verdict')).toHaveText('Moja odpowiedź była dobra');
});
