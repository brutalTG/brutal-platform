import { test } from 'node:test';
import assert from 'node:assert/strict';
import { followSessions } from './moved-sessions.ts';
import { summarize, type Facts, type Obs } from './results.ts';

const o = (pseudonym_id: string, session_id: string | null, text: string) => ({
  pseudonym_id, session_id, stimulus_id: 'c1', kind: 'choice', quality: 'valid', value: {}, value_text: text, value_number: null,
  latency_ms: 900, position: 0, stimulus: {}, context: {}, observed_at: '2026-12-22T00:00:00Z',
}) as Obs & { session_id: string | null };

test('quien reclama con un número que ya estaba no desaparece de Resultados', () => {
  const obs = [o('invitado', 's1', 'Sí'), o('otro', 's2', 'No')];
  // El invitado quedó archivado al unirse a "conocido"; su partida ahora es de "conocido".
  const facts = new Map<string, Facts>([
    ['invitado', { age: 22, is_minor: false, gender: 'Mujer', province: 'CABA', status: 'archived' }],
    ['conocido', { age: 22, is_minor: false, gender: 'Mujer', province: 'CABA', status: 'active' }],
    ['otro', { age: 30, is_minor: false, gender: 'Hombre', province: 'Interior', status: 'active' }],
  ]);
  const meta = new Map([['c1', { label: 'Pregunta', format: 'scene', options: ['Sí', 'No'] }]]) as any;
  const n = (xs: Obs[]) => (summarize(xs, facts, meta, { cut: 'none' } as any)[0].rows ?? []).reduce((a: number, r: any) => a + r.n, 0);
  assert.equal(n(obs), 1, 'así se perdía');
  assert.equal(n(followSessions(obs, [{ id: 's1', pseudonym_id: 'conocido' }, { id: 's2', pseudonym_id: 'otro' }])), 2);
});

test('sin partida o con la partida en su lugar, la respuesta no cambia de dueño', () => {
  const obs = [o('a', null, 'Sí'), o('b', 's9', 'Sí')];
  assert.deepEqual(followSessions(obs, []).map((x) => x.pseudonym_id), ['a', 'b']);
});
