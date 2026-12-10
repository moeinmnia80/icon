import test from 'node:test';
import assert from 'node:assert/strict';
import { slugify, toPascal, cleanCategory } from '../scripts/lib/naming.mjs';

test('slugify handles the awkward names found in the Figma file', () => {
  assert.equal(slugify('vuesax/linear/ethereum-(eth)'), 'ethereum-eth');
  assert.equal(slugify('vuesax/linear/litecoin(ltc)'), 'litecoin-ltc');
  assert.equal(slugify('vuesax/linear/celsius-(cel)-'), 'celsius-cel');
  assert.equal(slugify('vuesax/linear/ruler&pen'), 'ruler-pen');
  assert.equal(slugify('vuesax/linear/battery-2/3full'), 'battery-2-3full');
  assert.equal(slugify('document-normal'), 'document-normal');
});

test('toPascal is a valid identifier, digit-leading names get a prefix', () => {
  assert.equal(toPascal('arrow-left-2'), 'ArrowLeft2');
  assert.equal(toPascal('3d-cube-scan'), 'Icon3dCubeScan');
  assert.equal(toPascal('24-support'), 'Icon24Support');
  assert.match(toPascal('ethereum-eth'), /^[A-Za-z_$][\w$]*$/);
});

test('cleanCategory strips style words and fixes typos', () => {
  assert.equal(cleanCategory('Archive-bold'), 'Archive');
  assert.equal(cleanCategory('Car - Linear'), 'Car');
  assert.equal(cleanCategory('linear'), 'Misc');
  assert.equal(cleanCategory('Essetional'), 'Essential');
  assert.equal(cleanCategory('Money'), 'Money');
});
