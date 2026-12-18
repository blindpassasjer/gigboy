#!/usr/bin/env node
/**
 * Builds a design preview from previews/<name>/ into one self-contained HTML file,
 * dist-previews/<name>.html, that can be opened from disk or shared as a single page.
 *
 *   npm run preview:build -- tuner        # or metronome
 *   npx vite --config previews/tuner/vite.config.ts   # live dev server while designing
 */
/* global process */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const name = process.argv[2];
const available = fs.readdirSync(path.join(root, 'previews'));
if (!name || !available.includes(name)) {
  console.error(`Usage: npm run preview:build -- <${available.join('|')}>`);
  process.exit(1);
}

execFileSync('npx', ['vite', 'build', '--config', `previews/${name}/vite.config.ts`, '--logLevel', 'warn'], {
  cwd: root,
  stdio: 'inherit',
});

const dist = path.join(root, 'dist-previews', name);
let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
// Inline the built script and stylesheet (assets are already inlined as data: URLs).
html = html.replace(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/g, (_, file) => {
  const js = fs.readFileSync(path.join(dist, file), 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<script type="module">${js}</script>`;
});
html = html.replace(/<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+\.css)">/g, (_, file) =>
  `<style>${fs.readFileSync(path.join(dist, file), 'utf8')}</style>`);
if (/src="\.\/assets\/|href="\.\/assets\//.test(html)) throw new Error('Some assets were not inlined');

const out = path.join(root, 'dist-previews', `${name}.html`);
fs.writeFileSync(out, html);
console.log(`Wrote ${path.relative(root, out)} (${Math.round(html.length / 1024)} KB)`);
