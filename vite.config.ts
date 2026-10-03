/// <reference types="vitest" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png'],
      workbox: { globPatterns: ['**/*.{js,css,html,json,png,svg}'], maximumFileSizeToCacheInBytes: 5_000_000 },
      manifest: {
        name: 'German Vocabulary Trainer',
        short_name: 'Vokabeln',
        lang: 'en',
        display: 'standalone',
        start_url: './',
        background_color: '#ffffff',
        theme_color: '#1f6feb',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    coverage: { include: ['src/logic/**', 'tools/parse-entry.mjs'] },
  },
});
