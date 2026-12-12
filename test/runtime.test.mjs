// Runs against the built bundle:  npm run build && npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup as html } from 'react-dom/server';
import * as linear from '../dist/linear.js';
import { icon } from '../dist/index.js';

const render = (C, p) => html(createElement(C, p));

test('different icons render different drawings (the old package rendered identical icons)', () => {
  const names = ['Heart', 'Camera', 'Clock', 'Wallet', 'Home', 'Search', 'BitcoinBtc'];
  const outs = new Set(names.map((n) => render(linear[n])));
  assert.equal(outs.size, names.length);
});

test('every exported icon is a component carrying its own data', () => {
  const all = Object.entries(linear).filter(([, v]) => v && v.iconData);
  assert.ok(all.length >= 1000, `only ${all.length} icons`);
  const drawings = new Set(all.map(([, v]) => JSON.stringify(v.iconData.nodes)));
  assert.ok(drawings.size > all.length * 0.97, 'too many identical drawings');
});

test('stroked styles put stroke attributes on the root, fills do not', () => {
  assert.match(render(linear.Heart), /<svg[^>]*fill="none"[^>]*stroke="currentColor"[^>]*stroke-width="1.5"/);
  const fillIcon = icon('T', 'bold', [['M1 1H5V5Z']]);
  assert.match(render(fillIcon), /<svg[^>]*fill="currentColor"/);
  assert.doesNotMatch(render(fillIcon), /stroke/);
});

test('a 16px UI icon scales to fill the box (viewBox 0 0 16 16)', () => {
  assert.match(render(linear.Bell), /viewBox="0 0 16 16"/); // 4 numbers: x y w h
  assert.match(render(linear.Heart), /viewBox="0 0 24 24"/);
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
  assert.equal(linear.Camera.iconData.style, 'linear');
  assert.equal(linear.Camera.iconData.name, 'Camera');
  assert.ok(Array.isArray(linear.Camera.iconData.nodes));
});
