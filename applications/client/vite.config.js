import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { brickhouseDatabasePlugin } from '../server/scripts/vite-db-plugin.js';
import { brickhouseGitProxyPlugin } from '../server/scripts/vite-git-proxy.js';

const dbDir = fileURLToPath(new URL('../server/database/', import.meta.url));

// `npm run build` produces a normal static build in dist/.
// `npm run build:single` produces one self-contained dist-single/index.html
// (handy for opening BRICKHOUSE straight from disk – the app uses hash routing).
export default defineConfig(({ mode }) => ({
  envDir: fileURLToPath(new URL('./', import.meta.url)),
  base: './',
  plugins: mode === 'single'
    ? [react(), viteSingleFile()]
    : [react(), brickhouseDatabasePlugin(dbDir), brickhouseGitProxyPlugin({ dbDir })],
  build: mode === 'single'
    ? { outDir: 'dist-single', assetsInlineLimit: 100000000, chunkSizeWarningLimit: 2000 }
    : { outDir: 'dist', chunkSizeWarningLimit: 900 },
}));
