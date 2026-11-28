import { expect, test } from '@playwright/test';
import { currentAnswer, readDb, topicWords, words, writeDb } from './helpers';

/** Lernstand, wie ihn die Version vor dem Modul „Wohnen“ gespeichert hat. */
function oldProgress(id: string, box: number) {
  return { wordId: id, box, due: '2099-01-01', correct: box - 1, wrong: 0, difficult: false, autoDifficult: false, lastSeen: '2026-10-20' };
}

test('Lernstand aus der Vorversion bleibt nach dem Update sichtbar', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('module-a1')).toBeVisible();
  const [a, b, c] = words;
  await writeDb(page, 'progress', { [a.id]: oldProgress(a.id, 3), [b.id]: oldProgress(b.id, 4), [c.id]: oldProgress(c.id, 1) });

  await page.reload();
  await expect(page.getByTestId('module-a1-summary')).toHaveText('1000 words · 3 practised · 2 learned');
  await expect(page.getByTestId('stat-learned')).toContainText('2');
  await expect(page.getByTestId('module-wohnen-summary')).toHaveText(`${topicWords.length} words · 0 practised · 0 learned`);

  // Der alte Lernstand wird durch das neue Modul nicht angetastet
  const stored = await readDb<Record<string, { box: number }>>(page, 'progress');
  expect(Object.keys(stored).sort()).toEqual([a.id, b.id, c.id].sort());
  expect(stored[b.id].box).toBe(4);
});

test('Modul „Wohnen“: Themen-Kategorien lernen, A1 bleibt unberührt', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('module-wohnen').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Wohnen – Möbel und Zimmer');
  await expect(page.getByTestId('letter-Möbel & Geräte')).toContainText('0/35');
  await expect(page.getByTestId('letter-Zimmer')).toContainText('0/10');

  await page.getByTestId('letter-Zimmer').click();
  await expect(page.getByTestId('letter-Zimmer')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('start-learn')).toHaveText('Learn (10 words)');
  await page.getByTestId('start-learn').click();

  const { id, answer } = await currentAnswer(page);
  expect(id.startsWith('wohnen-')).toBe(true);
  await page.getByTestId('answer-input').fill(answer);
  await page.getByTestId('check').click();
  await expect.poll(async () => (await readDb<Record<string, unknown>>(page, 'progress'))?.[id]).toBeTruthy();

  await page.goto('/');
  await expect(page.getByTestId('module-wohnen-summary')).toContainText('1 practised');
  await expect(page.getByTestId('module-a1-summary')).toContainText('0 practised');
});
