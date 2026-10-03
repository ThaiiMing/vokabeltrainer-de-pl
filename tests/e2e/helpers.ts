import type { Page } from '@playwright/test';
import fs from 'node:fs';

export interface W { id: string; nr: number; de: string; acceptDe: string[]; acceptPl: string[] }
export const words: W[] = JSON.parse(fs.readFileSync('public/modules/a1.json', 'utf8')).words;
export const byId = new Map(words.map((w) => [w.id, w]));

/** Liest die aktuelle Karte und liefert eine richtige Antwort. */
export async function currentAnswer(page: Page) {
  const prompt = page.getByTestId('prompt');
  const id = (await prompt.getAttribute('data-word-id'))!;
  const lang = (await prompt.getAttribute('data-answer')) as 'de' | 'pl';
  const w = byId.get(id)!;
  return { id, lang, answer: (lang === 'de' ? w.acceptDe : w.acceptPl)[0] };
}

/** Wert aus der IndexedDB der App (idb-keyval Standard-Store). */
export async function readDb<T>(page: Page, key: string): Promise<T> {
  return page.evaluate(
    (k) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('keyval-store');
        req.onsuccess = () => {
          const get = req.result.transaction('keyval').objectStore('keyval').get(k);
          get.onsuccess = () => resolve(get.result);
          get.onerror = () => reject(get.error);
        };
        req.onerror = () => reject(req.error);
      }),
    key,
  ) as Promise<T>;
}

/** Modul öffnen, Buchstaben wählen und Lernen bzw. Test starten. */
export async function start(page: Page, letter = 'A', mode: 'learn' | 'test' = 'learn') {
  await page.goto('/');
  await page.getByTestId('module-a1').click();
  await page.getByTestId(`letter-${letter}`).click();
  await page.getByTestId(mode === 'learn' ? 'start-learn' : 'start-test').click();
}
