import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: 'http://localhost:4173' },
  projects: [
    { name: 'iphone-webkit', use: { ...devices['iPhone 15'], browserName: 'webkit' } },
    // Echter Offline-Neustart nur in Chromium: Playwright-WebKit kann offline nicht über den Service Worker navigieren
    { name: 'offline-chromium', testMatch: /offline\.spec\.ts/, use: { ...devices['Pixel 7'], browserName: 'chromium' } },
  ],
  webServer: { command: 'npm run build && npm run preview -- --port 4173 --strictPort', port: 4173, reuseExistingServer: true },
});
