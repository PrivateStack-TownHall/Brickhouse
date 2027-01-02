import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Dev and preview forward requests to the local API. Static builds stay portable.
const proxy = {
  '/api/': {
    target: process.env.BRICKHOUSE_API_URL || 'http://127.0.0.1:5078',
    changeOrigin: true,
    configure(server) {
      server.on('error', (error, request, response) => {
        if (response.writeHead && !response.headersSent) {
          response.writeHead(503, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify({ ok: false, error: 'Start the Brickhouse API first.' }));
        }
      });
    },
  },
};

// `npm run build` produces a normal static build in dist/.
// `npm run build:single` produces one self-contained dist-single/index.html
// (handy for opening BRICKHOUSE straight from disk – the app uses hash routing).
export default defineConfig(({ mode }) => ({
  envDir: fileURLToPath(new URL('./', import.meta.url)),
  base: './',
  server: { port: 5077, strictPort: true, proxy },
  preview: { port: 5077, strictPort: true, proxy },
  plugins: mode === 'single' ? [react(), viteSingleFile()] : [react()],
  build: mode === 'single'
    ? { outDir: 'dist-single', assetsInlineLimit: 100000000, chunkSizeWarningLimit: 2000 }
    : { outDir: 'dist', chunkSizeWarningLimit: 900 },
}));
