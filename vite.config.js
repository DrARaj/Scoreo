import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

const page = (f) => resolve(import.meta.dirname, 'app', f);

// Five pages, one build. `npm run build` → dist/ (upload that folder to any static host).
// `npm run dev:ui` hot-reloads the UI and proxies the API to `npm run dev` (port 8787).
export default defineConfig({
  root: 'app',
  base: './',
  plugins: [react()],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: page('index.html'), jury: page('jury.html'), screen: page('screen.html'),
        host: page('host.html'), results: page('results.html'), soundlab: page('soundlab.html'),
      },
    },
  },
  server: { proxy: { '/rest': 'http://localhost:8787', '/config.js': 'http://localhost:8787' } },
});
