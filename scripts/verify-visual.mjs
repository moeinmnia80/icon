#!/usr/bin/env node
// Pixel-compares every raw Figma SVG in data/ against what the built React component renders.
// If normalisation, rounding or the runtime ever drift from the design, this fails loudly.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Resvg } from '@resvg/resvg-js';
import { STYLES, toPascal } from './lib/naming.mjs';
import { parseSvg, serialize } from './lib/svg.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PX = 96;
const MEAN_LIMIT = 0.6; // mean abs channel diff (0-255) over the whole canvas
const MAX_LIMIT = 90; // worst single-pixel diff, anti-aliasing tolerance

const raster = (svg) => new Resvg(svg, { fitTo: { mode: 'width', value: PX }, background: 'white' }).render().pixels;

/** Raw Figma SVG on a 24-grid canvas, ink = black. Odd sizes are centred like the runtime does. */
function reference(text) {
  const svg = parseSvg(text);
  const [, , w, h] = (svg.attrs.viewBox ?? `0 0 ${svg.attrs.width} ${svg.attrs.height}`).split(/\s+/).map(Number);
  const S = Math.max(24, w, h);
  const inner = svg.children.map(serialize).join('').replace(/#292d32/gi, '#000');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}" fill="${svg.attrs.fill ?? 'none'}"><g transform="translate(${(S - w) / 2} ${(S - h) / 2})">${inner}</g></svg>`;
}

let checked = 0;
const failures = [];
for (const style of STYLES) {
  const dir = join(root, 'data', style);
  if (!existsSync(dir)) continue;
  const mod = await import(pathToFileURL(join(root, 'dist', `${style}.js`)).href);
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.svg'))) {
    const slug = file.slice(0, -4);
    const Comp = mod[toPascal(slug)];
    if (!Comp) {
      failures.push(`${style}/${slug}: missing export ${toPascal(slug)}`);
      continue;
    }
    const a = raster(reference(readFileSync(join(dir, file), 'utf8')));
    const b = raster(renderToStaticMarkup(createElement(Comp, { size: 24, color: '#000' })));
    let sum = 0, max = 0;
    for (let i = 0; i < a.length; i++) {
      const d = Math.abs(a[i] - b[i]);
      sum += d;
      if (d > max) max = d;
    }
    const mean = sum / a.length;
    checked++;
    if (mean > MEAN_LIMIT || max > MAX_LIMIT) failures.push(`${style}/${slug}: mean=${mean.toFixed(3)} max=${max}`);
  }
}

console.log(`visual check: ${checked} icons compared`);
if (failures.length) {
  console.error(`FAILED (${failures.length}):\n  ` + failures.slice(0, 50).join('\n  '));
  process.exit(1);
}
console.log('all icons match the Figma export');
