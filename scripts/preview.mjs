#!/usr/bin/env node
// Renders a PNG contact sheet: one row per icon, one column per style.  node scripts/preview.mjs [out.png] [--icons=heart,camera]
import { writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Resvg } from '@resvg/resvg-js';
import { STYLES, toPascal } from './lib/naming.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? join(root, 'preview.png');
const pick = process.argv.find((a) => a.startsWith('--icons='))?.slice(8).split(',');

const mods = {};
const slugs = new Set();
for (const s of STYLES) {
  mods[s] = await import(pathToFileURL(join(root, 'dist', `${s}.js`)).href);
  const dir = join(root, 'data', s);
  if (existsSync(dir)) readdirSync(dir).filter((f) => f.endsWith('.svg')).forEach((f) => slugs.add(f.slice(0, -4)));
}
const rows = (pick ?? [...slugs].sort()).slice(0, 24);
const CELL = 120, ICON = 64, PAD = 24;
const W = PAD * 2 + CELL * STYLES.length, H = PAD * 2 + CELL * rows.length;
let body = `<rect width="${W}" height="${H}" fill="#111214"/>`;
rows.forEach((slug, r) =>
  STYLES.forEach((style, c) => {
    const Comp = mods[style][toPascal(slug)];
    if (!Comp) return;
    const svg = renderToStaticMarkup(createElement(Comp, { size: ICON, color: '#f4f4f5' }));
    const x = PAD + c * CELL + (CELL - ICON) / 2, y = PAD + r * CELL + (CELL - ICON) / 2;
    body += svg.replace('<svg ', `<svg x="${x}" y="${y}" `);
  }),
);
const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
writeFileSync(out, new Resvg(sheet).render().asPng());
console.log(`wrote ${out} (${rows.length} icons x ${STYLES.length} styles)`);
