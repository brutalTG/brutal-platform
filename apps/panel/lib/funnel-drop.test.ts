import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstCard, isInternalCampaign, ofDrop, placeIn } from './funnel-drop.ts';

test('con dos Drops en juego, cada persona cuenta en el suyo', () => {
  const nodes = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
  const starts = [{ node_id: 'a', drop_slug: 'futuro' }, { node_id: 'b', drop_slug: 'en-camino' }, { node_id: 'e', drop_slug: 'futuro' }];
  const plays = [{ node_id: 'c', drop_id: 'D2' }, { node_id: 'e', drop_id: 'D2' }];
  // d no abrió ni jugó nada todavía: aparece en los dos. e abrió uno y también jugó el otro: cuenta en los dos.
  assert.deepEqual(ofDrop(nodes, { id: 'D1', slug: 'futuro' }, starts, plays).map((n) => n.id), ['a', 'd', 'e']);
  assert.deepEqual(ofDrop(nodes, { id: 'D2', slug: 'en-camino' }, starts, plays).map((n) => n.id), ['b', 'c', 'd', 'e']);
});

test('primera carta: ver, tocar y contestar; contestar implica las otras dos', () => {
  assert.deepEqual(firstCard(undefined, 0), { seen: false, touched: false, answered: false });
  assert.deepEqual(firstCard(new Set(['card_view']), 0), { seen: true, touched: false, answered: false });
  assert.deepEqual(firstCard(new Set(['card_touch']), 0), { seen: true, touched: true, answered: false });
  assert.deepEqual(firstCard(undefined, 1), { seen: true, touched: true, answered: true });
});

test('las campañas de prueba no se mezclan con los anuncios', () => {
  for (const c of ['prueba-claude', 'claude-check', 'prueba-nacho', 'qa-1', 'bauti']) assert.equal(isInternalCampaign(c), true, c);
  for (const c of ['ig-futuro-persona', 'apps-plataforma-texto', 'd04-ig-feed']) assert.equal(isInternalCampaign(c), false, c);
});

test('orden cambiado con el Drop en juego: cada partida se cuenta con el suyo', () => {
  const cfg = { previousOrders: [{ through: 1, cards: ['tapa', 'gente', 'frena'] }] };
  assert.equal(placeIn(cfg, 1, 'frena', 0), 2);
  assert.equal(placeIn(cfg, 1, 'tapa', 1), 0);
  assert.equal(placeIn(cfg, 2, 'frena', 0), 0);
  assert.equal(placeIn(undefined, 1, 'frena', 0), 0);
});
