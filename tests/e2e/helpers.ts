import type { Page } from '@playwright/test';
import fs from 'node:fs';

export interface W { id: string; nr: number; de: string; acceptDe: string[]; acceptPl: string[] }
const readWords = (file: string): W[] => JSON.parse(fs.readFileSync(`public/modules/${file}`, 'utf8')).words;
export const words: W[] = readWords('a1.json');
export const topicWords: W[] = readWords('wohnen.json');
export const byId = new Map([...words, ...topicWords].map((w) => [w.id, w]));

/** Schreibt einen Wert in die IndexedDB der App, z. B. Lernstand einer älteren App-Version. */
export async function writeDb(page: Page, key: string, value: unknown): Promise<void> {
  await page.evaluate(
    ([k, v]) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('keyval-store');
        req.onsuccess = () => {
          const db = req.result;
          try {
            const tx = db.transaction('keyval', 'readwrite');
            tx.objectStore('keyval').put(v, k as string);
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => {
              db.close();
              reject(tx.error);
            };
          } catch (e) {
            db.close();
            reject(e); // z. B. Store existiert noch nicht
          }
        };
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('IndexedDB blockiert'));
      }),
    [key, value] as const,
  );
}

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
