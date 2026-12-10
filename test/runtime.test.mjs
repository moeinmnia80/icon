// Runs against the built bundle:  npm run build && npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup as html } from 'react-dom/server';
import * as linear from '../dist/linear.js';
import * as bold from '../dist/bold.js';
import * as bulk from '../dist/bulk.js';
import * as twotone from '../dist/twotone.js';
import { STYLES } from '../scripts/lib/naming.mjs';

const render = (C, p) => html(createElement(C, p));

test('every style renders a DIFFERENT drawing for the same icon (the old package rendered identical icons)', async () => {
  const outs = new Set();
  for (const s of STYLES) {
    const mod = await import(`../dist/${s}.js`);
    outs.add(render(mod.Camera));
  }
  assert.equal(outs.size, STYLES.length);
});

test('different icons in one style render different paths', () => {
  assert.notEqual(render(linear.Heart), render(linear.Camera));
});

test('stroked styles put stroke attributes on the root, fills do not', () => {
  assert.match(render(linear.Heart), /<svg[^>]*fill="none"[^>]*stroke="currentColor"[^>]*stroke-width="1.5"/);
  assert.match(render(bold.Heart), /<svg[^>]*fill="currentColor"/);
  assert.doesNotMatch(render(bold.Heart), /stroke/);
});

test('bulk / twotone keep their 0.4 secondary layer', () => {
  assert.match(render(bulk.Heart), /opacity="0.4"/);
  assert.match(render(twotone.Camera), /opacity="0.4"/);
});

test('props: size, strokeWidth, color, className, ref-compatible, mirror', () => {
  const out = render(linear.Heart, { size: 32, strokeWidth: 2, color: 'red', className: 'x', mirror: true });
  assert.match(out, /width="32" height="32"/);
  assert.match(out, /stroke-width="2"/);
  assert.match(out, /color="red"/);
  assert.match(out, /class="x"/);
  assert.match(out, /scaleX\(-1\)/);
});

test('a11y: decorative by default, labelled when titled', () => {
  assert.match(render(linear.Heart), /aria-hidden="true"/);
  const labelled = render(linear.Heart, { title: 'Like' });
  assert.match(labelled, /role="img"/);
  assert.match(labelled, /<title>Like<\/title>/);
  assert.doesNotMatch(labelled, /aria-hidden/);
  assert.doesNotMatch(render(linear.Heart, { 'aria-label': 'Like' }), /aria-hidden/);
});

test('iconData is exposed for the CLI', () => {
  assert.equal(bold.Camera.iconData.style, 'bold');
  assert.equal(bold.Camera.iconData.name, 'Camera');
  assert.ok(Array.isArray(bold.Camera.iconData.nodes));
});
