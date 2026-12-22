import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expandScenes } from './scenes.ts';
import { summarize, type Facts, type Obs, type StimulusMeta } from './results.ts';

// Lo que graba el servidor para cada carta del Drop 04 (sceneObservation): value = { scene, ...data, items? },
// value_text = la respuesta (null si hay ítems), kind 'scale' si data.value es número.
const o = (p: string, scene: number, answer: string | null, data: any = {}, items?: any[]): Obs => {
  const value: any = { scene, ...data };
  if (items) value.items = items;
  const scale = typeof data.value === 'number';
  return {
    pseudonym_id: p, stimulus_id: `c${scene}`, kind: scale ? 'scale' : 'choice', quality: 'valid', value,
    value_text: items ? null : answer, value_number: scale ? data.value : null, latency_ms: 1200, position: scene,
    stimulus: { text: TEXT[scene], format: 'scene' }, context: {}, observed_at: '2026-12-17T00:00:00Z',
  };
};
const TEXT: Record<number, string> = { 1: 'Agenda', 2: 'Factura', 3: 'Combo', 4: 'Colchón', 9: 'De cada 10', 10: 'Viejos', 13: 'Tres', 14: 'Ráfaga', 15: 'Personaje' };
const FR = ['Lo quiero, pero todavía no estoy para eso', 'Lo quiero, pero Argentina no me tira un centro', 'No lo quiero, ando bien así', 'Ya lo tengo o estoy en eso'];
const M = ['Casa propia', 'Hijos', 'Laburo estable'];
const raf = (r: string[]) => [['Gastar', 'Ahorrar'], ['Plan', 'Improviso'], ['Perrito', 'Bebé'], ['Para siempre', 'Por ahora']]
  .map((p, j) => r[j] === '-' ? { item: p.join(' / '), respuesta: 'sin respuesta', sinRespuesta: true } : { item: p.join(' / '), respuesta: r[j], ms: 900, lado: 'largo' });

const obs: Obs[] = [];
const play = (p: string, a: any) => {
  obs.push(o(p, 1, a.cal, { nivel: 3 }));
  obs.push(o(p, 2, 'El aire', { opcion: 0 }));
  obs.push(o(p, 3, M.map((m, j) => `${m}: ${a.grid[j]}`).join(' · '), { casa: a.grid[0], hijos: a.grid[1], laburo: a.grid[2] }, M.map((m, j) => ({ item: `Vos · ${m}`, respuesta: a.grid[j], ms: 800 }))));
  obs.push(o(p, 4, '3 meses', { tramo: 2 }));
  obs.push(o(p, 9, `${a.perc} de cada 10`, { value: a.perc }));
  obs.push(o(p, 10, 'x', { si: 1 }, M.map((m, j) => ({ item: `Tus viejos · ${m}`, respuesta: a.vie[j] }))));
  obs.push(o(p, 13, 'x', {}, [{ item: 'Tu jubilación…', respuesta: a.pol, ms: 700 }]));
  obs.push(o(p, 14, 'x', { largos: 2 }, raf(a.raf)));
  obs.push(o(p, 15, 'El viernes eterno', { key: 'vie', h: 0.2, rr: 0.5, contra: null }));
};
play('p1', { cal: 'Algo el año que viene', grid: [FR[0], FR[2], FR[3]], perc: 3, vie: ['Sí', 'Sí', 'No'], pol: 'Me la armo yo', raf: ['Gastar', 'Plan', 'Bebé', '-'] });
play('p2', { cal: 'Algo en unos meses', grid: [FR[1], FR[2], FR[0]], perc: 7, vie: ['No', 'Ni idea', 'Sí'], pol: 'Prefiero no decir', raf: ['Ahorrar', 'Improviso', 'Perrito', 'Por ahora'] });
play('p3', { cal: 'Algo el año que viene', grid: [FR[1], FR[1], FR[3]], perc: 5, vie: ['Sí', 'No', 'Sí'], pol: 'Que la garantice el Estado', raf: ['Gastar', 'Plan', 'Perrito', 'Para siempre'] });

const meta = new Map<string, StimulusMeta>([
  ['c1', { label: 'Agenda', format: 'scene', order: 0, options: ['Nada más allá de esta semana', 'Algo este mes', 'Algo en unos meses', 'Algo el año que viene', 'Algo de dentro de dos años en adelante'] }],
  ['c2', { label: 'Factura', format: 'scene', order: 1, options: ['El aire', 'Las salidas', 'Las suscripciones', 'El delivery', 'Nada'] }],
  ['c3', { label: 'Combo', format: 'scene', order: 2, options: FR, sceneItems: M.map((m) => ({ item: `Vos · ${m}`, options: FR })) }],
  ['c4', { label: 'Colchón', format: 'scene', order: 3, options: ['Ni a fin de mes', '1 mes', '3 meses', '6 meses', '1 año', 'Más de un año', 'Vivo con mis viejos'] }],
  ['c9', { label: 'De cada 10', format: 'scene', order: 8, min: 0, max: 10 }],
  ['c10', { label: 'Viejos', format: 'scene', order: 9, sceneItems: M.map((m) => ({ item: `Tus viejos · ${m}`, options: ['Sí', 'No', 'Ni idea'] })) }],
  ['c13', { label: 'Tres', format: 'scene', order: 12, sceneItems: [{ item: 'Para que tu generación tenga casa…', options: ['Que el Estado dé créditos baratos', 'Que el mercado baje los precios solo', 'Prefiero no decir'] }, { item: 'Tu jubilación…', options: ['Que la garantice el Estado', 'Me la armo yo', 'Prefiero no decir'] }, { item: '¿Quién le debe a quién?', options: ['El país me debe a mí', 'Yo le debo al país', 'Nadie le debe nada a nadie', 'Prefiero no decir'] }] }],
  ['c14', { label: 'Ráfaga', format: 'scene', order: 13, sceneItems: [['Gastar', 'Ahorrar'], ['Plan', 'Improviso'], ['Perrito', 'Bebé'], ['Para siempre', 'Por ahora']].map((p) => ({ item: p.join(' / '), options: p })) }],
  ['c15', { label: 'Personaje', format: 'scene', order: 14, options: ['El arquitecto sin terreno', 'El rebelde con agenda', 'El atajador de penales', 'El viernes eterno', 'El adulto del grupo'] }],
] as any);
const facts = new Map<string, Facts>(['p1', 'p2', 'p3'].map((p, i) => [p, { age: 20 + i, is_minor: false, gender: ['Mujer', 'Hombre', 'No binario'][i], province: ['CABA', 'GBA Sur', 'Interior'][i], status: 'active' }]));

test('Drop 04: cada carta se lee bien en Resultados', () => {
  const x = expandScenes(obs, meta);
  const blocks = summarize(x.obs, facts, x.meta, { cut: 'none', groupRafaga: true });
  const by = (t: string) => blocks.filter((b: any) => b.title === t || b.subtitle === t || String(b.title).startsWith(t));
  const rows = (b: any) => Object.fromEntries((b.rows ?? []).map((r: any) => [r.label, r.n]));
  // 1: respuesta estable (no el año), dentro de las opciones de la carta.
  assert.equal(rows(by('Agenda')[0])['Algo el año que viene'], 2);
  // 3: un bloque por mandato con las cuatro frases, aunque solo se hayan usado dos (antes se leía como ráfaga de dos).
  const combo = by('Vos · ');
  assert.equal(combo.length, 3);
  assert.equal(combo[0].view, undefined);
  assert.equal(rows(by('Vos · Hijos')[0])[FR[2]], 2);
  // 9: escala de 0 a 10.
  assert.equal(by('De cada 10')[0].view?.type, 'scale');
  // 10: por ítem, separado de la carta 3.
  assert.deepEqual(by('Tus viejos · ').map((b: any) => b.title), ['Tus viejos · Casa propia', 'Tus viejos · Hijos', 'Tus viejos · Laburo estable']);
  // 13: los tres ítems, con «Prefiero no decir» como respuesta válida.
  assert.equal(rows(by('Tu jubilación…')[0])['Prefiero no decir'], 1);
  // 14: ráfaga de cuatro pares, cada par orientado como en la carta (A = la primera palabra).
  const raf = blocks.find((b: any) => b.view?.type === 'split') as any;
  assert.deepEqual(raf.view.items.map((i: any) => [i.label, i.a, i.b]), [['Gastar / Ahorrar', 'Gastar', 'Ahorrar'], ['Plan / Improviso', 'Plan', 'Improviso'], ['Perrito / Bebé', 'Perrito', 'Bebé'], ['Para siempre / Por ahora', 'Para siempre', 'Por ahora']]);
  // 15: el personaje.
  assert.equal(rows(by('Personaje')[0])['El viernes eterno'], 3);
});

test('Drop 04: género y zona (contestados entre cartas) abren cada respuesta en Resultados', () => {
  const x = expandScenes(obs, meta);
  for (const cut of ['genero', 'zona'] as const) {
    const blocks = summarize(x.obs, facts, x.meta, { cut, groupRafaga: true });
    const p = blocks.find((b: any) => b.title === 'Personaje') as any;
    assert.equal(p.groups.length, 3, cut);
  }
});

