import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectComponents, assignSlugs, styleOfPage } from '../scripts/lib/figma.mjs';
import { sync } from '../scripts/figma-sync.mjs';

const comp = (id, name, x = 0, y = 0, w = 24, h = 24) => ({ id, type: 'COMPONENT', name, absoluteBoundingBox: { x, y, width: w, height: h }, children: [{ type: 'GROUP' }] });
const page = {
  children: [
    { id: 'f1', type: 'FRAME', name: 'Arrow', children: [
      { type: 'FRAME', name: 'Styles', children: [] },
      comp('1:1', 'vuesax/linear/arrow-left', 684, 188),
      comp('1:2', 'vuesax/linear/arrow-left', 364, 252),
      comp('1:3', 'vuesax/linear/ethereum-(eth)', 0, 0),
      comp('1:4', 'vuesax/bulk/misplaced', 0, 0),
      comp('1:5', 'vuesax/linear/mobile', 0, 0, 16, 20),
      { type: 'FRAME', name: 'nested', children: [comp('1:6', 'vuesax/linear/deep', 5, 5)] },
    ] },
    { type: 'COMPONENT', name: 'Component', id: 'f2', absoluteBoundingBox: { x: 0, y: 0, width: 24, height: 24 } },
    { id: 'f3', type: 'FRAME', name: 'Big layout', children: [comp('2:1', 'vuesax/linear/huge', 0, 0, 400, 300)] },
  ],
};

test('styleOfPage maps Figma page names', () => {
  assert.equal(styleOfPage('Two Tone'), 'twotone');
  assert.equal(styleOfPage('OutLine'), 'outline');
  assert.equal(styleOfPage('Cover'), null);
});

test('collectComponents: finds nested icons, skips layout frames, generic names and mislabelled styles', () => {
  const { found, warnings } = collectComponents(page, 'linear');
  assert.deepEqual(found.map((f) => f.base).sort(), ['arrow-left', 'arrow-left', 'deep', 'ethereum-eth', 'mobile']);
  assert.equal(found[0].category, 'Arrow');
  assert.equal(warnings.length, 1);
});

test('assignSlugs: identical artwork collapses, different artwork is numbered in reading order', () => {
  const { found } = collectComponents(page, 'linear');
  const svg = { '1:1': '<a/>', '1:2': '<b/>', '1:3': 'e', '1:5': 'm', '1:6': 'd' };
  const { items, renamed } = assignSlugs(found, (it) => svg[it.id]);
  const byId = Object.fromEntries(items.map((i) => [i.id, i.slug]));
  assert.equal(byId['1:1'], 'arrow-left'); // reading order: smaller y first
  assert.equal(byId['1:2'], 'arrow-left-2');
  assert.deepEqual(new Set(Object.values(byId)).size, items.length);
  assert.equal(renamed.length, 1);

  const same = assignSlugs(found, () => '<same/>');
  assert.equal(same.collapsed.length, 1);
});

test('sync(): end-to-end against a mocked Figma API', async () => {
  const calls = [];
  const svgFor = (id) => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M1 1 ${id}" stroke-width="1.5" stroke="#292D32"/></svg>`;
  const fetchImpl = async (url) => {
    calls.push(url);
    const ok = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => body });
    if (url.includes('?depth=1')) return ok({ name: 'Vuesax', version: 'v1', lastModified: 'x', document: { children: [{ id: '0:1', name: 'Cover' }, { id: '0:2', name: 'Linear' }] } });
    if (url.includes('/nodes?')) {
      const id = decodeURIComponent(url.split('ids=')[1].split('&')[0]);
      if (id === '0:2') return ok({ nodes: { '0:2': { document: { ...page, children: page.children.map(({ id, type, name }) => ({ id, type, name })) } } } });
      return ok({ nodes: { [id]: { document: page.children.find((f) => f.id === id) } } });
    }
    if (url.includes('/images/')) {
      const ids = decodeURIComponent(url.split('ids=')[1].split('&')[0]).split(',');
      return ok({ err: null, images: Object.fromEntries(ids.map((i) => [i, `https://s3.test/${i}`])) });
    }
    return ok(svgFor(url.split('/').pop()));
  };
  const root = mkdtempSync(join(tmpdir(), 'icons-'));
  const s = await sync({ token: 't', styles: ['linear'], root, fetchImpl, log: () => {} });
  assert.equal(s.styles.linear, 5);
  assert.deepEqual(readdirSync(join(root, 'data/linear')).sort(), ['arrow-left-2.svg', 'arrow-left.svg', 'deep.svg', 'ethereum-eth.svg', 'mobile.svg']);
  assert.equal(JSON.parse(readFileSync(join(root, 'data/manifest.json'), 'utf8')).styles.linear['ethereum-eth'].category, 'Arrow');
  assert.ok(calls.every((u) => !u.includes('Cover')));

  // second run, same version -> served from cache, only the metadata + page calls happen
  const before = calls.filter((u) => u.includes('/images/')).length;
  await sync({ token: 't', styles: ['linear'], root, fetchImpl, log: () => {} });
  assert.equal(calls.filter((u) => u.includes('/images/')).length, before);
  assert.ok(existsSync(join(root, '.figma-cache')));
});

test('client retries when the connection is cut mid-download ("terminated")', async () => {
  const { createClient } = await import('../scripts/lib/figma.mjs');
  let n = 0;
  const fetchImpl = async () => {
    if (n++ === 0) throw new TypeError('terminated');
    return { ok: true, status: 200, json: async () => ({ name: 'x', version: '1' }) };
  };
  const api = createClient({ token: 't', fetchImpl, log: () => {} });
  assert.equal((await api.getFileMeta('k')).version, '1');
  assert.equal(n, 2);
});

test('a multi-day 429 fails fast with an explanation instead of sleeping for days', async () => {
  const { createClient } = await import('../scripts/lib/figma.mjs');
  const headers = new Map([['retry-after', '399462'], ['x-figma-plan-tier', 'starter'], ['x-figma-rate-limit-type', 'low']]);
  const fetchImpl = async () => ({ ok: false, status: 429, headers: { get: (k) => headers.get(k) } });
  const api = createClient({ token: 't', fetchImpl, log: () => {} });
  await assert.rejects(() => api.getFileMeta('k'), /Figma rate limit.*4\.6 days/s);
});
