// Runs the real bin against the generated data (npm run generate first). No React needed: the CLI reads JSON.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const bin = join(import.meta.dirname, '..', 'bin', 'cli.mjs');
const run = (...args) => spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8' });
const tmp = () => mkdtempSync(join(tmpdir(), 'icon-cli-'));

test('search finds real icons (regression: "search wallet" used to print nothing)', () => {
  const r = run('search', 'wallet');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /linear: .*empty-wallet/);
  assert.match(r.stdout, /\bwallet\b/);
  assert.doesNotMatch(r.stdout, /No icons match/);
});

test('add writes the icon, a barrel and the runtime', () => {
  const out = tmp();
  try {
    const r = run('add', 'heart', '--style=linear', `--out=${out}`);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(existsSync(join(out, 'icon-base.ts')));
    assert.match(readFileSync(join(out, 'linear', 'heart.ts'), 'utf8'), /export const Heart = \/\*#__PURE__\*\/ icon\("Heart", "linear"/);
    assert.equal(readFileSync(join(out, 'linear', 'index.ts'), 'utf8'), "export * from './heart';\n");
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('flags accept both "--style=linear" and "--style linear"', () => {
  const a = tmp();
  const b = tmp();
  try {
    assert.equal(run('add', 'heart', '--style=linear', `--out=${a}`).status, 0);
    assert.equal(run('add', 'heart', '--style', 'linear', '--out', b).status, 0);
    assert.equal(readFileSync(join(a, 'linear', 'heart.ts'), 'utf8'), readFileSync(join(b, 'linear', 'heart.ts'), 'utf8'));
  } finally {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
});

test('"all" expands to every style that has icons, and unknown styles are refused', () => {
  const out = tmp();
  try {
    assert.equal(run('add', 'camera', '--style=all', `--out=${out}`).status, 0);
    assert.deepEqual(readdirSync(out).sort(), ['icon-base.ts', 'linear']);
    assert.equal(run('add', 'camera', '--style=bold', `--out=${out}`).status, 1);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('existing files are kept unless --force', () => {
  const out = tmp();
  try {
    run('add', 'heart', `--out=${out}`);
    assert.match(run('add', 'heart', `--out=${out}`).stdout, /exists, use --force/);
    assert.doesNotMatch(run('add', 'heart', '--force', `--out=${out}`).stdout, /exists/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('mistakes fail loudly and write nothing', () => {
  const out = tmp();
  try {
    for (const args of [['--sytle=linear'], ['--style=nope'], ['--out']]) {
      const r = run('add', 'heart', ...args, ...(args[0] === '--out' ? [] : [`--out=${out}`]));
      assert.equal(r.status, 1, args.join(' '));
    }
    assert.deepEqual(readdirSync(out), []);
    assert.equal(run('add', 'nope-not-an-icon', '--style=linear', `--out=${out}`).status, 1);
    assert.equal(run('frobnicate').status, 1);
    assert.equal(run('--help').status, 0);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('the generated data matches the catalog (no icon is listed without data)', () => {
  const root = join(import.meta.dirname, '..', 'src');
  const catalog = JSON.parse(readFileSync(join(root, 'catalog.json'), 'utf8'));
  for (const [style, entries] of Object.entries(catalog.styles)) {
    const data = JSON.parse(readFileSync(join(root, 'data', `${style}.json`), 'utf8'));
    assert.deepEqual(Object.keys(data).sort(), entries.map((e) => e.slug).sort(), style);
  }
});
