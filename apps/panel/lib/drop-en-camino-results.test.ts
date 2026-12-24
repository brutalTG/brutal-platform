import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { expandScenes } from './scenes.ts';
import { summarize, type Facts, type Obs, type StimulusMeta } from './results.ts';

// Las cartas salen del SQL que se carga en la base: si cambia una opción ahí o en la página, esto avisa.
const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');
const cards: any[] = JSON.parse(read('packages/db/content/drop-en-camino.sql').split('$cards$')[1]);
const page = read('apps/drops/public/x/en-camino/index.html');
const card = (scene: number) => cards[scene - 1].content;

const meta = new Map<string, StimulusMeta>(cards.map((c) => [`c${c.content.scene}`, { ...c.content, label: c.content.text, format: 'scene', order: c.pos }] as any));

// Lo que graba el servidor (sceneObservation): orden → ranking, número → escala, ítems → un valor por ítem.
const o = (p: string, scene: number, answer: string | null, data: any = {}, items?: any[]): Obs => ({
  pseudonym_id: p, stimulus_id: `c${scene}`, quality: 'valid', latency_ms: 1200, position: cards[scene - 1].pos,
  kind: Array.isArray(data.order) ? 'ranking' : typeof data.value === 'number' ? 'scale' : 'choice',
  value: { scene, ...data, ...(items ? { items } : {}) }, value_text: items ? null : answer, value_number: data.value ?? null,
  stimulus: { text: card(scene).text, format: 'scene' }, context: {}, observed_at: '2026-12-22T00:00:00Z',
} as any);
const items = (scene: number, picks: (string | null)[]) => card(scene).sceneItems.map((it: any, j: number) =>
  picks[j] == null ? { item: it.item, respuesta: 'sin respuesta', sinRespuesta: true, ms: null } : { item: it.item, respuesta: picks[j], ms: 900 });

const obs: Obs[] = [];
const JOBS: string[] = card(4).options;
const play = (p: string, order: number[], gen: number, pos: number, rf: string[], caro: number[], burst: (number | null)[]) => {
  for (const c of cards) {
    const n = c.content.scene;
    if (n === 4) obs.push(o(p, n, 'x', { order: order.map((i) => JOBS[i]) }));
    else if (n === 5) obs.push(o(p, n, 'x', {}, items(n, rf)));
    else if (n === 7) obs.push(o(p, n, 'x', { value: gen }));
    else if (n === 9) obs.push(o(p, n, 'x', { value: pos, distancia: Math.abs(pos - 63) }));
    else if (n === 13) obs.push(o(p, n, 'x', {}, items(n, caro.map((i, j) => c.content.sceneItems[j].options[i]))));
    else if (n === 16) obs.push(o(p, n, 'x', {}, items(n, burst.map((i, j) => (i == null ? null : c.content.sceneItems[j].options[i])))));
    else obs.push(o(p, n, c.content.options[0]));
  }
};
play('p1', [0, 1, 2, 3, 4], 80, 63, ['Real', 'Real', 'Fake'], [0, 0, 0, 0], [0, 0, 0, 0, 0]);
play('p2', [0, 2, 1, 4, 3], 50, 40, ['Fake', 'Real', 'Real'], [1, 0, 1, 0], [1, 1, 0, 0, null]);
play('p3', [1, 0, 2, 3, 4], 20, 70, ['Real', 'Fake', 'Fake'], [0, 1, 0, 1], [0, 1, 1, 1, 1]);
const facts = new Map<string, Facts>(['p1', 'p2', 'p3'].map((p, i) => [p, { age: 20 + i, is_minor: false, gender: ['Mujer', 'Hombre', 'No binario'][i], province: ['CABA', 'GBA Sur', 'Interior'][i], status: 'active' }]));
const x = expandScenes(obs, meta);
const all = (cut: any) => summarize(x.obs, facts, x.meta, { cut, groupRafaga: true }) as any[];
const find = (bs: any[], n: number) => bs.find((b) => b.title === card(n).text || b.subtitle === card(n).text);

test('En camino: la página y la base dicen exactamente lo mismo', () => {
  assert.equal(cards.length, 16);
  assert.deepEqual(cards.map((c) => c.content.scene), Array.from({ length: 16 }, (_, i) => i + 1));
  // Abre con el juego de frenar, y la página suelta juega en el mismo orden que la base.
  const order = [...cards].sort((a, b) => a.pos - b.pos).map((c) => c.content.scene);
  assert.equal(order[0], 9);
  assert.deepEqual([...cards].map((c) => c.pos).sort((a, b) => a - b), Array.from({ length: 16 }, (_, i) => i));
  assert.ok(page.includes(`ORDER = [${order.join(', ')}]`));
  const said = page.replaceAll("\\'", "'");
  for (const c of cards) {
    const opts = [...(c.content.options ?? []), ...(c.content.sceneItems ?? []).flatMap((s: any) => [...s.options, ...(s.item.includes(' / ') ? [] : [s.item])])];
    for (const t of opts) assert.ok(said.includes(`'${t}'`), `falta en la página: ${t}`);
  }
  for (const [item, right] of Object.entries(card(5).bonus.key)) assert.ok(said.includes(`{ t: '${item}', r: '${right}' }`), item);
  assert.ok(page.includes(`GOAL = ${card(9).bonus.target}`));
});

test('En camino: tickets, 210 de base y solo tickets', () => {
  assert.equal(cards.reduce((a, c) => a + c.tickets, 0), 210);
  assert.ok(!/reward_cash_usd\s*=\s*[1-9]/.test(read('packages/db/content/drop-en-camino.sql')));
});

test('En camino: cada carta se lee bien en Resultados', () => {
  const bs = all('none');
  // Una respuesta por persona en las de elegir, con todas las opciones de la carta.
  for (const n of [1, 2, 3, 6, 8, 10, 11, 12, 14, 15]) {
    const b = find(bs, n);
    assert.ok(b, `carta ${n}`);
    assert.equal(b.rows.find((r: any) => r.label === card(n).options[0])?.n, 3, `carta ${n}`);
  }
  // 4: orden, con posición promedio (1 = la que menos vergüenza da).
  const rk = find(bs, 4).view;
  assert.equal(rk?.type, 'ranking');
  assert.equal(rk.items.length, 5);
  assert.equal(Number(rk.items.find((i: any) => i.label === JOBS[0]).avgPos).toFixed(1), '1.3');
  // 7 y 9: escalas.
  assert.equal(find(bs, 7).view?.type, 'scale');
  assert.equal(find(bs, 9).view?.type, 'scale');
  // 5, 13 y 16: ítem por ítem, orientados como en la carta.
  const split = bs.filter((b) => b.view?.type === 'split').flatMap((b) => b.view.items);
  for (const n of [5, 13, 16]) for (const it of card(n).sceneItems) {
    const s = split.find((i: any) => i.label === it.item);
    assert.deepEqual([s?.a, s?.b], it.options, it.item);
  }
});

test('En camino: género y zona abren cada respuesta', () => {
  for (const cut of ['genero', 'zona']) assert.equal(find(all(cut), 10).groups.length, 3, cut);
});
