import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contradictionText, drop04Caption, drop04Profile, SELLOS } from './drop04.ts';

test('arma el personaje con textos propios, no con lo que manda el teléfono', () => {
  const p = drop04Profile({ key: 'arq', h: 0.7, rr: 0.8, pv: 2, tiene: 1, contra: { id: 'casa_firma', a: SELLOS[2] }, name: 'cualquier cosa' });
  assert.ok(p);
  assert.equal(p.name, 'El arquitecto sin terreno');
  assert.equal(p.parents, 2);
  assert.equal(p.mine, 1);
  assert.match(p.contradiction ?? '', /no lo quiero, ando bien así/);
  assert.match(drop04Caption(p), /^Te salió: El arquitecto sin terreno\./);
});

test('descarta personajes, números y contradicciones que no existen', () => {
  assert.equal(drop04Profile({ key: 'hack' }), null);
  assert.equal(drop04Profile(null), null);
  const p = drop04Profile({ key: 'vie', h: 9, rr: -3, pv: 7, tiene: 'x' });
  assert.ok(p);
  assert.equal(p.horizon, 1);
  assert.equal(p.hope, 0);
  assert.equal(p.parents, null);
  assert.equal(drop04Profile({ key: 'adu', pv: null, tiene: 3 })?.parents, null);
  assert.equal(p.mine, 0);
  assert.equal(contradictionText({ id: 'hijos', a: 'texto inventado' }), null);
  assert.equal(contradictionText({ id: 'otra', a: SELLOS[0] }), null);
});
