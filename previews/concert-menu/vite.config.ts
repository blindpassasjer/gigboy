import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Built into one self-contained HTML file by scripts/build-preview.mjs (npm run preview:build -- concert-menu).
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react()],
  publicDir: fileURLToPath(new URL('../../public', import.meta.url)),
  base: './',
  build: {
    copyPublicDir: false,
    outDir: fileURLToPath(new URL('../../dist-previews/concert-menu', import.meta.url)),
    emptyOutDir: true,
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 4000,
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
