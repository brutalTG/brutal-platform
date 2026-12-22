import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ofDrop } from './funnel-drop.ts';

test('con dos Drops en juego, cada persona cuenta en el suyo', () => {
  const nodes = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
  const starts = [{ node_id: 'a', drop_slug: 'futuro' }, { node_id: 'b', drop_slug: 'en-camino' }, { node_id: 'e', drop_slug: 'futuro' }];
  const plays = [{ node_id: 'c', drop_id: 'D2' }, { node_id: 'e', drop_id: 'D2' }];
  // d no abrió ni jugó nada todavía: aparece en los dos. e abrió uno y también jugó el otro: cuenta en los dos.
  assert.deepEqual(ofDrop(nodes, { id: 'D1', slug: 'futuro' }, starts, plays).map((n) => n.id), ['a', 'd', 'e']);
  assert.deepEqual(ofDrop(nodes, { id: 'D2', slug: 'en-camino' }, starts, plays).map((n) => n.id), ['b', 'c', 'd', 'e']);
});
