import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expandScenes, NO_ANSWER, SKIP } from './scenes.ts';
import { summarize, toCsv, type Facts, type Obs, type StimulusMeta } from './results.ts';
import { exportResults } from './results-export.ts';

const o = (p: string, stim: string, value: any, extra: Partial<Obs> = {}): Obs => ({
  pseudonym_id: p, stimulus_id: stim, kind: 'choice', quality: 'valid', value, value_text: null, value_number: null,
  latency_ms: null, position: 1, stimulus: { text: 'Escena', format: 'scene' }, context: {}, observed_at: '2026-12-03T00:00:00Z', ...extra,
});
const people = ['p1', 'p2', 'p3', 'p4'];
const facts = new Map<string, Facts>(people.map((p, i) => [p, { age: 19 + i, is_minor: false, gender: i % 2 ? 'Hombre' : 'Mujer', province: 'CABA', status: 'active' }]));
const it = (item: string, respuesta: string, ms: number | null, x: any = {}) => ({ item, respuesta, ms, ...x });

// Escena de deslizar: una tarjeta de práctica siempre primera y dos ítems mezclados, con pasos, tiempo agotado y un toque fantasma.
const swipe = [
  o('p1', 's', { scene: 3, items: [it('Práctica', 'Gratis', 900, { lado: 'derecha' }), it('Netflix', 'Paso factura', 2000, { lado: 'izquierda' }), it('Redes', 'Gratis', 3000, { lado: 'derecha' })], choices: ['Gratis', 'Paso factura', 'Gratis'] }),
  o('p2', 's', { scene: 3, items: [it('Práctica', 'sin respuesta', null, { sinRespuesta: true }), it('Redes', 'Paso factura', 2500, { lado: 'derecha' }), it('Netflix', 'Paso factura', 1800, { lado: 'derecha' })] }),
  o('p3', 's', { scene: 3, items: [it('Práctica', 'Gratis', 700, { lado: 'izquierda' }), it('Netflix', 'Paso', 600, { lado: 'paso' }), it('Redes', 'sin respuesta', null, { sinRespuesta: true })] }),
  o('p4', 's', { scene: 3, items: [it('Práctica', 'Gratis', 800, { lado: 'derecha' }), it('Redes', 'Gratis', 120, { lado: 'derecha', descartado: true }), it('Netflix', 'Gratis', 2200, { lado: 'izquierda' })] }),
];
const meta = new Map<string, StimulusMeta>([['s', { label: '¿Gratis o pasás factura?', format: 'scene', order: 2 }], ['m', { label: 'Viernes', format: 'scene', order: 10 }], ['v', { label: '¿Cuánto pagás?', format: 'scene', order: 8 }]]);

test('escena de deslizar: ráfaga por ítem (no por posición), sin la práctica, con pasos y tiempo agotado aparte', () => {
  const x = expandScenes(swipe, meta);
  const [b] = summarize(x.obs, facts, x.meta, { cut: 'none', groupRafaga: true });
  assert.equal(b.view?.type, 'split');
  const items = (b.view as any).items;
  assert.deepEqual(items.map((i: any) => i.label).sort(), ['Netflix', 'Redes']);
  const netflix = items.find((i: any) => i.label === 'Netflix'), redes = items.find((i: any) => i.label === 'Redes');
  assert.deepEqual([netflix.a, netflix.b, netflix.n, netflix.aPct], ['Gratis', 'Paso factura', 3, 33.3]);
  assert.deepEqual(netflix.others, [{ label: SKIP, n: 1 }]);
  assert.deepEqual([redes.n, redes.aPct], [2, 50]); // el toque de 120 ms no cuenta
  assert.deepEqual(redes.others, [{ label: NO_ANSWER, n: 1 }]);
  assert.equal(netflix.medianMs, 2000);
});

test('archivo para Claude: la ráfaga de una escena trae ítems y los que no eligieron', () => {
  const x = expandScenes(swipe, meta);
  const d = exportResults({ obs: x.obs, facts, meta: x.meta, name: 'D', app: 'drops', id: 'd', study: null, opt: {} });
  const q = (d.preguntas as any[])[0];
  assert.equal(q.tipo, 'Ráfaga');
  assert.equal(q.items.length, 2);
  assert.deepEqual(q.items.find((i: any) => i.item === 'Netflix').no_eligieron, [{ respuesta: SKIP, n: 1, pct_de_los_que_lo_vieron: 25 }]);
});

test('escena con ítems de varias opciones: una pregunta de elegir por ítem', () => {
  const multi = people.map((p, i) => o(p, 'm', { scene: 11, items: [
    it('La cita', ['Depende', 'Chau', 'Segunda cita igual', 'sin respuesta'][i], i === 3 ? null : 5000, { sinRespuesta: i === 3 }),
    it('El famoso', ['Unfollow', 'Lo sigo', 'Unfollow', 'Ganas no me faltan'][i], 4000),
  ] }));
  const x = expandScenes(multi, meta);
  const blocks = summarize(x.obs, facts, x.meta, { cut: 'none', groupRafaga: true });
  assert.deepEqual(blocks.map((b) => b.title), ['La cita', 'El famoso']);
  assert.equal(blocks[0].rows.find((r) => r.label === NO_ANSWER)?.n, 1);
  assert.equal(blocks[1].rows.find((r) => r.label === 'Unfollow')?.pct, 50);
  assert.equal(blocks[0].rows.find((r) => r.label === 'Depende')?.medianMs, 5000);
});

test('invitado: un bloque por invitado, sin duplicar filas en la planilla', () => {
  const veto = [
    o('p1', 'v', { invitado: 'Laje', tipo: 'apaga' }, { value_text: 'Apago el stream', latency_ms: 9000 }),
    o('p2', 'v', { invitado: 'Laje', tipo: 'nada' }, { value_text: 'Nada, lo miro igual', latency_ms: 9000 }),
    o('p3', 'v', { invitado: 'Grabois', tipo: 'nada' }, { value_text: 'Nada, lo miro igual', latency_ms: 9000 }),
  ];
  const x = expandScenes(veto, meta);
  const blocks = summarize(x.obs, facts, x.meta, { cut: 'none', groupRafaga: true });
  assert.deepEqual(blocks.map((b) => [b.title, b.n]), [['Escena', 3], ['Escena\nInvitado: Grabois', 1], ['Escena\nInvitado: Laje', 2]]);
  assert.equal(toCsv(x.obs, facts, x.meta, { cut: 'none' }).split('\n').length, 1 + 3);
  // Con un solo invitado posible no se abre nada.
  assert.equal(expandScenes(veto.slice(0, 2), meta).obs.length, 2);
});

test('escalera: un tramo por escalón, con su texto', () => {
  const sc = people.map((p, i) => o(p, 'e', { value: i, escalon: `Escalón ${i}` }, { kind: 'scale', value_number: i }));
  const [b] = summarize(sc, facts, new Map([['e', { label: 'Escalera', min: 0, max: 4 }]]), { cut: 'none' });
  const v = b.view as any;
  assert.equal(v.buckets.length, 5);
  assert.deepEqual([v.buckets[1].from, v.buckets[1].n, v.buckets[1].label], [1, 1, 'Escalón 1']);
});
