import { expect, test, type Page } from '@playwright/test';

// Hier bewusst MIT Service Worker: die App muss nach dem ersten Laden ohne Internet funktionieren.
test.use({ serviceWorkers: 'allow' });

async function waitForServiceWorker(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
    }
  });
}

test('Offline-Speicher enthält App, Wortliste und Icons', async ({ page }) => {
  await page.goto('/');
  await waitForServiceWorker(page);
  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) for (const req of await (await caches.open(name)).keys()) urls.push(new URL(req.url).pathname);
    return urls;
  });
  for (const path of ['/index.html', '/modules/index.json', '/modules/a1.json', '/icons/apple-touch-icon.png', '/manifest.webmanifest']) {
    expect(cached, path).toContain(path);
  }
  expect(cached.some((u) => /\/assets\/index-.*\.js$/.test(u))).toBe(true);
  expect(cached.some((u) => /\/assets\/index-.*\.css$/.test(u))).toBe(true);
});

test('App startet und funktioniert offline', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright-WebKit kann offline nicht über den Service Worker navigieren (Safari auf dem iPhone schon)');
  await page.goto('/');
  await expect(page.getByTestId('module-a1')).toBeVisible();
  await waitForServiceWorker(page);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('module-a1-summary')).toContainText('1000 Wörter');
  await page.getByTestId('module-a1').click();
  await page.getByTestId('letter-B').click();
  await page.getByTestId('start-learn').click();
  await expect(page.getByTestId('prompt-text')).not.toBeEmpty();
});

test('Manifest und Icons für den Home-Bildschirm sind erreichbar', async ({ page, request }) => {
  await page.goto('/');
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(manifestHref!)).json();
  expect(manifest).toMatchObject({ short_name: 'Vokabeln', display: 'standalone', lang: 'de' });
  for (const icon of manifest.icons) expect((await request.get(icon.src)).status()).toBe(200);
  const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  expect((await request.get(touch!)).headers()['content-type']).toContain('image/png');
});
