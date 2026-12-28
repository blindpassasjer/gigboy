import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Built into one self-contained HTML file by scripts/build-preview.mjs (npm run preview:build -- chords).
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [
    react(),
    {
      // The page is not served from the site root, so load the guitar samples (public/guitar-acoustic,
      // copied next to the page) from a relative address.
      name: 'relative-samples',
      enforce: 'pre',
      transform: (code, id) => (id.endsWith('/midiPlayer.ts') ? code.replace("'/guitar-acoustic/'", "'./guitar-acoustic/'") : undefined),
    },
  ],
  publicDir: fileURLToPath(new URL('../../public', import.meta.url)),
  // Signed out: the chord finder opens on guitar.
  resolve: { alias: [{ find: /.*\/context\/AuthContext$/, replacement: fileURLToPath(new URL('./fakeAuth.ts', import.meta.url)) }] },
  base: './',
  build: {
    copyPublicDir: false,
    outDir: fileURLToPath(new URL('../../dist-previews/chords', import.meta.url)),
    emptyOutDir: true,
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 4000,
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
