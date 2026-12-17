// Escenas con varios ítems (Drops con tema, formato `scene`).
// Una escena guarda todo adentro de su respuesta: value.items = [{ item, respuesta, ms, lado, sinRespuesta, descartado }].
// La carta no trae la lista de ítems ni sus opciones, y el orden se mezcla por persona, así que no se puede leer
// por posición como una ráfaga común. Acá se pasan a la forma que el motor de resultados ya entiende:
//   · si cada ítem tiene dos opciones → una ráfaga, con los ítems en un orden fijo;
//   · si tiene más → una pregunta de elegir por ítem.
// "Paso" y "No respondió a tiempo" quedan como respuestas aparte (no cuentan para el porcentaje de una ráfaga).
// Los toques de menos de 300 ms (descartado) no cuentan. La tarjeta de práctica no se muestra.
// Además: si una escena guarda a qué invitado le tocó a cada persona, se abre un bloque por invitado.
// Sin base de datos: se prueba solo (scenes.test.ts).

import type { Obs, StimulusMeta } from './results.ts';

export const NO_ANSWER = 'No respondió a tiempo';
export const SKIP = 'Paso';

type RawItem = { item?: unknown; respuesta?: unknown; ms?: unknown; lado?: unknown; sinRespuesta?: unknown; descartado?: unknown };
type Reading = { label: string; real: boolean; ms: number | null; discarded: boolean };

const clean = (x: unknown) => String(x ?? '').trim();
const hasItems = (o: Obs) => Array.isArray(o.value?.items) && o.value.items.length > 0 && o.value.items.every((x: any) => x && typeof x === 'object' && 'item' in x && 'respuesta' in x);

/** Qué pasó con un ítem: eligió una opción (real), pasó, no llegó o fue un toque fantasma. */
function read(it: RawItem): Reading {
  const label = clean(it.respuesta);
  const ms = typeof it.ms === 'number' && Number.isFinite(it.ms) ? it.ms : null;
  if (it.sinRespuesta === true || label.toLowerCase() === 'sin respuesta' || label === '') return { label: NO_ANSWER, real: false, ms: null, discarded: false };
  if (clean(it.lado).toLowerCase() === 'paso') return { label: SKIP, real: false, ms, discarded: false };
  if (it.descartado === true) return { label, real: false, ms, discarded: true };
  return { label, real: true, ms, discarded: false };
}

export function expandScenes(obs: Obs[], meta: Map<string, StimulusMeta>): { obs: Obs[]; meta: Map<string, StimulusMeta> } {
  const outMeta = new Map(meta);
  const byStim = new Map<string, Obs[]>();
  for (const o of obs) if (o.stimulus_id && hasItems(o)) (byStim.get(o.stimulus_id) ?? byStim.set(o.stimulus_id, []).get(o.stimulus_id)!).push(o);

  type Plan = { items: string[]; options: Map<string, string[]>; binary: boolean };
  const plans = new Map<string, Plan>();
  for (const [sid, list] of byStim) {
    const pos = new Map<string, number[]>();
    const labels = new Map<string, Map<string, number>>();
    for (const o of list) (o.value.items as RawItem[]).forEach((it, i) => {
      const name = clean(it.item);
      (pos.get(name) ?? pos.set(name, []).get(name)!).push(i);
      const r = read(it);
      if (!r.real) return;
      const m = labels.get(name) ?? labels.set(name, new Map()).get(name)!;
      m.set(r.label, (m.get(r.label) ?? 0) + 1);
    });
    // Práctica: si los ítems se mezclan y uno sale siempre primero, es la tarjeta de práctica.
    const shuffled = [...pos.values()].some((xs) => new Set(xs).size > 1);
    const practice = shuffled ? [...pos.entries()].filter(([, xs]) => xs.every((x) => x === 0)).map(([n]) => n) : [];
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const items = [...pos.keys()].filter((n) => !practice.includes(n)).sort((a, b) => mean(pos.get(a)!) - mean(pos.get(b)!) || a.localeCompare(b, 'es'));
    const options = new Map<string, string[]>(items.map((n) => {
      const m = labels.get(n) ?? new Map<string, number>();
      // Una etiqueta suelta (una o dos veces, menos del 2%) es una respuesta cruzada de otra tarjeta: no es una opción.
      const total = [...m.values()].reduce((a, b) => a + b, 0);
      const real = [...m.entries()].filter(([, c]) => !(c <= 2 && c / total < 0.02)).map(([l]) => l);
      return [n, real.sort((a, b) => a.localeCompare(b, 'es'))] as const;
    }));
    const base = meta.get(sid);
    // Si la carta declara sus ítems y opciones, mandan: no depende de qué respondió la gente (con pocas respuestas
    // una pregunta de cuatro opciones parecería de dos), y las opciones salen en el orden de la carta.
    const declared = base?.sceneItems?.length ? base.sceneItems : null;
    if (declared) {
      items.splice(0, items.length, ...declared.map((x) => x.item));
      options.clear();
      for (const x of declared) options.set(x.item, x.options);
    }
    plans.set(sid, { items, options, binary: items.length > 0 && items.every((n) => options.get(n)!.length <= 2) });
    const plan = plans.get(sid)!;
    if (plan.binary) {
      outMeta.set(sid, { ...base, format: 'scene_rafaga', itemLabels: items, itemOptions: items.map((n) => { const [a = 'A', b = 'B'] = options.get(n)!; return [a, b] as [string, string]; }), labelA: null, labelB: null });
    } else {
      outMeta.delete(sid);
      items.forEach((n, i) => outMeta.set(`${sid}~${i}`, { ...base, label: n, format: 'scene', order: (base?.order ?? 0) + (i + 1) / 100, options: options.get(n), key: null, refLabel: null, signalPairId: null }));
    }
  }

  const out: Obs[] = [];
  const guests = new Map<string, string[]>();
  for (const o of obs) {
    const plan = o.stimulus_id ? plans.get(o.stimulus_id) : undefined;
    if (!plan) {
      out.push(o);
      // Una escena que guarda el invitado que le tocó a cada persona: se repite la respuesta en un bloque por invitado.
      const guest = typeof o.value?.invitado === 'string' ? clean(o.value.invitado) : '';
      if (guest && o.stimulus_id && o.kind === 'choice' && o.value_text) {
        const sid = o.stimulus_id;
        const list = guests.get(sid) ?? guests.set(sid, []).get(sid)!;
        if (!list.includes(guest)) list.push(guest);
        const title = o.stimulus?.text ?? meta.get(sid)?.label ?? '';
        out.push({ ...o, stimulus_id: `${sid}~invitado:${guest}`, stimulus: { ...o.stimulus, text: `${title}\nInvitado: ${guest}` }, context: { ...o.context, derived: true } });
      }
      continue;
    }
    const { value_text: _t, ...rest } = o;
    const { items: raw, choices: _c, ...extra } = o.value as { items: RawItem[]; choices?: unknown } & Record<string, unknown>;
    const got = new Map(raw.map((it) => [clean(it.item), read(it)]));
    const valid = (n: string, r: Reading | undefined) => (r && !r.discarded && (!r.real || plan.options.get(n)!.includes(r.label)) ? r : undefined);
    if (plan.binary) {
      const rs = plan.items.map((n) => valid(n, got.get(n)));
      out.push({ ...rest, value_text: null, value: { ...extra, choices: rs.map((r) => r?.label ?? null), meta: { item_latency_ms: rs.map((r) => (r?.real ? r.ms : null)) } } });
    } else {
      plan.items.forEach((n, i) => {
        const r = valid(n, got.get(n));
        if (!r) return;
        out.push({ ...rest, stimulus_id: `${o.stimulus_id}~${i}`, kind: 'choice', value: { ...extra, item: n, ...(r.real ? {} : { timed_out: r.label === NO_ANSWER }) }, value_text: r.label, value_number: null, latency_ms: r.real ? r.ms : null, stimulus: { ...o.stimulus, text: n } });
      });
    }
  }
  for (const [sid, list] of guests) {
    if (list.length < 2) continue;
    const base = meta.get(sid);
    [...list].sort((a, b) => a.localeCompare(b, 'es')).forEach((g, i) => outMeta.set(`${sid}~invitado:${g}`, { ...base, order: (base?.order ?? 0) + (i + 1) / 100, key: null, refLabel: null, signalPairId: null }));
  }
  // Con un solo invitado posible no hay nada que comparar: se sacan esas copias.
  const single = new Set([...guests].filter(([, l]) => l.length < 2).map(([sid]) => sid));
  return { obs: single.size ? out.filter((o) => !(o.context?.derived && single.has(String(o.stimulus_id).split('~invitado:')[0]))) : out, meta: outMeta };
}
