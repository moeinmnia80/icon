import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeSvg, roundPath, UnsafeSvg } from '../scripts/lib/svg.mjs';

const wrap = (inner, attrs = 'width="24" height="24" viewBox="0 0 24 24"') =>
  `<svg ${attrs} fill="none" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
const S = 'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" stroke="#292D32"';

test('real linear icon: plain stroked path, no per-path extras', () => {
  const r = normalizeSvg(readFileSync('data/linear/heart.svg', 'utf8'), 'linear');
  assert.equal(r.ok, true);
  assert.equal(r.nodes.length, 1);
  assert.equal(r.nodes[0].length, 1);
});

test('bulk-style artwork keeps its 0.4 opacity layer', () => {
  const r = normalizeSvg(wrap('<path opacity="0.4" d="M1 1H5V5Z" fill="#292D32"/><path d="M2 2H4V4Z" fill="#292D32"/>'), 'bulk');
  assert.deepEqual(r.nodes.map((n) => n[1]), [0.4, undefined]);
});

test('custom miterlimit is kept as a per-path extra (no raw fallback)', () => {
  const r = normalizeSvg(wrap('<path d="M1 1H5" stroke="#17191C" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="miter" stroke-miterlimit="10"/>'), 'linear');
  assert.equal(r.ok, true);
  assert.deepEqual(r.nodes[0][2], { j: 'miter', l: 10 });
});

test('brand / UI ink colours all become currentColor', () => {
  for (const c of ['#292D32', '#17191C', '#51526C']) {
    const r = normalizeSvg(wrap(`<path d="M1 1H5" stroke="${c}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`), 'linear');
    assert.equal(r.ok, true, c);
  }
});

test('a fill path inside a stroke style is flagged, not silently stroked', () => {
  const r = normalizeSvg(wrap(`<path d="M1 1H5" ${S}/><path d="M2 2H4V4Z" fill="#292D32"/>`), 'linear');
  assert.equal(r.nodes[0].length, 1);
  assert.deepEqual(r.nodes[1][2], { m: 'f' });
});

test('stroke width / cap overrides are kept per path', () => {
  const r = normalizeSvg(wrap(`<path d="M1 1H5" stroke="#292D32" stroke-width="2" stroke-linecap="butt" stroke-linejoin="round"/>`), 'linear');
  assert.deepEqual(r.nodes[0][2], { w: 2, c: 'butt' });
});

test('shapes become paths; evenodd is preserved', () => {
  const r = normalizeSvg(wrap(`<circle cx="12" cy="12" r="5" fill="#292D32" fill-rule="evenodd"/>`), 'bold');
  assert.match(r.nodes[0][0], /^M7 12A5 5/);
  assert.deepEqual(r.nodes[0][2], { r: 1 });
});

test('square non-24 artwork keeps its own grid; non-square is centred on a square canvas', () => {
  const r = normalizeSvg(wrap(`<path d="M1 1H5" ${S}/>`, 'width="20" height="20" viewBox="0 0 20 20"'), 'linear');
  assert.deepEqual(r.vb, [0, 0, 20]);
  const m = normalizeSvg(wrap(`<path d="M1 1H5" ${S}/>`, 'width="16" height="20" viewBox="0 0 16 20"'), 'linear');
  assert.deepEqual(m.vb, [-2, 0, 20]);
});

test('harmless full-canvas clipPath is ignored', () => {
  const r = normalizeSvg(
    wrap(`<g clip-path="url(#c)"><path d="M1 1H5" ${S}/></g><defs><clipPath id="c"><rect width="24" height="24" fill="white"/></clipPath></defs>`),
    'linear',
  );
  assert.equal(r.ok, true);
});

test('anything unsafe falls back to raw instead of being dropped', () => {
  for (const inner of [
    `<path d="M1 1H5" ${S} transform="rotate(5)"/>`,
    `<path d="M1 1H5" fill="url(#g)"/><defs><linearGradient id="g"/></defs>`,
    `<path d="M1 1H5" fill="#ffffff"/>`,
    `<mask id="m"><rect/></mask><path d="M1 1H5" fill="#292D32"/>`,
  ]) {
    const r = normalizeSvg(wrap(inner), 'bold');
    assert.equal(r.ok, false, inner);
    assert.ok(r.raw.length > 0);
    assert.ok(!/292d32/i.test(r.raw), 'ink colour must become currentColor');
  }
});

test('roundPath strips float noise but never touches arc commands', () => {
  assert.equal(roundPath('M8.68998 2.00001L1.5 2'), 'M8.69 2L1.5 2');
  assert.equal(roundPath('M1 1a1.00001 1 0 011 1'), 'M1 1a1.00001 1 0 011 1');
});

// ---- raw fallback: the markup ends up in dangerouslySetInnerHTML in every consumer, so it is allow-listed
const RAW = 'stroke="#292D32" transform="translate(0 0)"'; // a transform forces the raw fallback

test('raw fallback keeps harmless artwork and swaps the ink colour', () => {
  const r = normalizeSvg(wrap(`<path d="M1 1H5" ${RAW}/>`), 'linear');
  assert.equal(r.ok, false);
  assert.match(r.raw, /<path d="M1 1H5"/);
  assert.match(r.raw, /stroke="currentColor"/);
});

for (const [name, inner] of [
  ['a <script> element', `<path d="M1 1H5" ${RAW}/><script>alert(1)</script>`],
  ['an event handler', `<path d="M1 1H5" ${RAW} onload="alert(1)"/>`],
  ['a javascript: link', `<a href="javascript:alert(1)"><path d="M1 1H5" ${RAW}/></a>`],
  ['<foreignObject>', `<path d="M1 1H5" ${RAW}/><foreignObject><div/></foreignObject>`],
  ['an external url()', `<path d="M1 1H5" ${RAW} fill="url(https://evil.example/x)"/>`],
  ['markup smuggled in a value', `<path d="M1 1H5" ${RAW} id="a&gt;&lt;script"/>`],
]) {
  test(`raw fallback rejects ${name}`, () => {
    assert.throws(() => normalizeSvg(wrap(inner), 'linear'), UnsafeSvg);
  });
}
