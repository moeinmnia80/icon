#!/usr/bin/env node
// Guards `npm pack` / `npm publish`: dist/ is git-ignored, so a forgotten build silently
// ships a package whose CLI and exports are missing. Fail loudly instead.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const required = [
  'catalog.json',
  'index.js',
  'index.cjs',
  'index.d.ts',
  'linear.js',
  'bold.js',
  'outline.js',
  'twotone.js',
  'bulk.js',
  'broken.js',
];

const missing = required.filter((f) => !existsSync(join(root, 'dist', f)));
if (missing.length) {
  console.error(`✖ dist/ is incomplete — missing: ${missing.join(', ')}`);
  console.error('  Run `npm run build` before packing/publishing (prepack should have done this).');
  process.exit(1);
}
console.log(`✓ dist/ complete (${required.length} required files present)`);
