import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: 'http://localhost:4319' },
  projects: [
    { name: 'iphone-webkit', use: { ...devices['iPhone 15'], browserName: 'webkit' } },
    // Echter Offline-Neustart nur in Chromium: Playwright-WebKit kann offline nicht über den Service Worker navigieren
    { name: 'offline-chromium', testMatch: /offline\.spec\.ts/, use: { ...devices['Pixel 7'], browserName: 'chromium' } },
  ],
  // Immer frisch bauen, nie einen alten Server wiederverwenden (sonst testet man einen veralteten Stand)
  webServer: { command: 'npm run build && npm run preview -- --port 4319 --strictPort', port: 4319, reuseExistingServer: false },
});
