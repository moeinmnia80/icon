#!/usr/bin/env node
// Extracted Figma export folders (z0..zN) -> data/linear/<slug>.svg + data/manifest.json
// Slug = the icon's own element name only (no "vuesax", no style word).
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync, rmSync } from 'node:fs';
import { join, basename } from 'node:path';
import { toPascal } from './lib/naming.mjs';

const SRC = process.argv[2];          // folder holding z0..zN
const OUT = process.argv[3] ?? 'data';
const style = 'linear';

const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? walk(p) : p.endsWith('.svg') ? [p] : [];
});

const slugify = (s) => s.toLowerCase().replace(/&/g, '-').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** "Note_Icon_UIA" -> "note", "Credit_card_Icon_UIA-1" -> "credit-card", "autonio-(niox)" -> "autonio-niox" */
function cleanName(raw, group) {
  let n = raw.replace(/\.svg$/i, '');
  if (group === 'ui') {
    n = n.replace(/[_-]?(Comp|Icons?)(_UIA)?(?=[_-]|\d|$)/gi, '').replace(/[_-]?UIA/gi, '');
  }
  const slug = slugify(n);
  // "aave-(aave)" -> "aave": the ticker repeats the name
  return group === 'crypto' ? slug.replace(/^(.+)-\1$/, '$1') : slug;
}

const zipDirs = readdirSync(SRC).filter((d) => /^z\d+$/.test(d)).sort((a, b) => +a.slice(1) - +b.slice(1));
const items = [];
for (const z of zipDirs) {
  for (const file of walk(join(SRC, z)).sort()) {
    const text = readFileSync(file, 'utf8');
    const base = basename(file);
    const vb = (text.match(/viewBox="([^"]+)"/) ?? [])[1] ?? '';
    const group = /_UIA|Icon\.svg$|^[A-Z]/.test(base) && vb.startsWith('0 0 16') ? 'ui'
      : /#17191C/i.test(text) ? 'crypto' : 'core';
    items.push({ file, base, text, group, zip: +z.slice(1), parent: file.slice(join(SRC, z).length + 1).split('/')[0] });
  }
}

// core first (they keep the plain name), then crypto, then ui; stable by zip number
const order = { core: 0, crypto: 1, ui: 2 };
items.sort((a, b) => order[a.group] - order[b.group] || a.zip - b.zip || a.base.localeCompare(b.base));

const excluded = [];
// verified visually: the export is a filled blob, not a clean outline
const BROKEN = new Set(['Bicycle2_Icon_UIA.svg']);
const used = new Set();   // slugs
const usedNames = new Set(); // PascalCase component names must be unique too (filter2 vs filter-2)
const manifest = { styles: { [style]: {} } };
const map = [];
rmSync(join(OUT, style), { recursive: true, force: true });
mkdirSync(join(OUT, style), { recursive: true });

for (const it of items) {
  // Figma "outside stroke" exports (<use>/<mask>) can't be turned into plain paths safely -> listed, not shipped.
  if (/<use\b|<mask\b|<image\b/.test(it.text) || BROKEN.has(it.base)) {
    excluded.push({ from: it.base, zip: it.zip, reason: BROKEN.has(it.base) ? 'renders incorrectly (filled outline export)' : 'uses <use>/<mask> (outside-stroke export); re-export with "Outline stroke"' });
    continue;
  }
  let slug = cleanName(it.base, it.group);
  if (!slug) slug = slugify(it.parent); // e.g. "Cloud/Icon/UIA.svg" -> "cloud"
  if (!slug) slug = 'icon';
  let final = slug, i = 2;
  while (used.has(final) || usedNames.has(toPascal(final))) final = `${slug}-${i++}`;   // different icon, same name -> numeric suffix
  used.add(final);
  usedNames.add(toPascal(final));
  writeFileSync(join(OUT, style, `${final}.svg`), it.text);
  manifest.styles[style][final] = { category: it.group === 'crypto' ? 'Brands' : it.group === 'ui' ? 'UI' : 'Misc' };
  map.push({ slug: final, from: it.base, zip: it.zip, group: it.group });
}
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest));
writeFileSync(join(OUT, 'import-map.json'), JSON.stringify(map, null, 1));
writeFileSync(join(OUT, 'import-excluded.json'), JSON.stringify(excluded, null, 1));
const c = (g) => map.filter((m) => m.group === g).length;
if (excluded.length) console.log(`excluded ${excluded.length}: ${excluded.map((e) => e.from).join(', ')}`);
console.log(`imported ${map.length}  core=${c('core')} crypto=${c('crypto')} ui=${c('ui')}  renamed-dups=${map.filter((m) => m.slug !== cleanName(m.from, m.group)).length}`);
