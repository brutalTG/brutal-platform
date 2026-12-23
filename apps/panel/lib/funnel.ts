'use server';
// ============================================================
// EMBUDO EN VIVO — de dónde viene la gente y dónde se baja
// ============================================================
// Cohorte: personas nuevas (nodos creados en la ventana), agrupadas por canal de entrada
// (ads:<campaña> del link web, ads:whatsapp-jugar del anuncio a WhatsApp, whatsapp, ads:amigo…).
// Pasos: entró → vio la placa → tocó ENTRO → terminó el onboarding → empezó el Drop → lo terminó → reclamó por WhatsApp.
// ============================================================

import { from } from './db';
import { firstCard, isInternalCampaign, ofDrop, placeIn } from './funnel-drop';

export type FunnelWindow = '1h' | 'hoy' | 'ayer' | 'hoy_ayer' | '7d' | 'todo';
/** Experimentos (Drops) para elegir en el embudo: el que está en juego primero. */
export type FunnelDropOption = { slug: string; name: string; status: string; from: string | null; to: string | null };
/** meta: el evento del Pixel de Meta que corresponde a este paso, para comparar con el Administrador de eventos. */
export type FunnelStep = { key: string; label: string; n: number; meta?: string };
/** ads = anuncios reales; organic = sin anuncio (WhatsApp, web, amigos); internal = pruebas del equipo. */
export type ChannelKind = 'ads' | 'organic' | 'internal';
export type FunnelChannel = { channel: string; label: string; kind: ChannelKind; steps: FunnelStep[]; liveNow: number };
export type FunnelData = {
  at: string;
  window: FunnelWindow;
  drop: { slug: string; name: string; from: string | null; to: string | null } | null;
  drops: FunnelDropOption[];
  /** El rango que de verdad se mira: la ventana recortada a cuando el experimento estuvo en juego. */
  range: { from: string; to: string | null };
  channels: FunnelChannel[];
  /** Dónde se bajan en el onboarding: personas cuya última pregunta vista fue esa y no lo terminaron. */
  onboardingDrop: { step: string; label: string; reached: number; leftHere: number }[];
  /** Carta por carta: cuántos llegaron y cuántos se fueron ahí (sin actividad hace más de 10 minutos). */
  cards: { position: number; label: string; reached: number; leftHere: number }[];
  /** La base de WhatsApp que vuelve: nodos que ya existían antes del experimento (no son gente nueva). */
  base: FunnelChannel | null;
  liveNow: number;
  error?: string;
};

const ONB_LABELS: Record<string, string> = { single: 'Pantalla única (edad, género, zona)', intro: 'Entrá a Brutal', nickname: 'Apodo', age: 'Edad', gender: 'Género', location: 'Dónde vivís', closing: 'Cierre' };
// Campañas del equipo para probar (no son gente de los anuncios): van aparte, plegadas.
const channelKind = (c: string): ChannelKind => {
  if (!c.startsWith('ads:') || c === 'ads:amigo') return 'organic';
  return isInternalCampaign(c.slice(4)) ? 'internal' : 'ads';
};
const channelLabel = (c: string) =>
  c === 'ads:whatsapp-jugar' ? 'Anuncio → WhatsApp (JUGAR)' : c === 'ads:ig-ab-drop' ? 'Anuncio de Instagram → Drop' : c === 'whatsapp' ? 'Escribieron al WhatsApp sin anuncio'
    : c === 'ads:amigo' ? 'Link de un amigo' : c === 'web' ? 'Web sin campaña'
    : channelKind(c) === 'internal' ? `Prueba: ${c.slice(4)}` : c.startsWith('ads:') ? `Anuncio → Drop (campaña "${c.slice(4)}")` : c;

/** Medianoche de Buenos Aires (UTC-3) de hoy, en ISO; days = días para atrás. */
function arMidnight(days = 0) {
  const ar = new Date(Date.now() - 3 * 3600_000);
  return new Date(Date.UTC(ar.getUTCFullYear(), ar.getUTCMonth(), ar.getUTCDate() - days) + 3 * 3600_000).toISOString();
}
/** Ventana de tiempo: desde y hasta (null = ahora). 'todo' = desde siempre (lo recorta el experimento). */
function rangeOf(w: FunnelWindow): { since: string; until: string | null } {
  const now = Date.now();
  if (w === '1h') return { since: new Date(now - 3600_000).toISOString(), until: null };
  if (w === '7d') return { since: new Date(now - 7 * 86400_000).toISOString(), until: null };
  if (w === 'ayer') return { since: arMidnight(1), until: arMidnight(0) };
  if (w === 'hoy_ayer') return { since: arMidnight(1), until: null };
  if (w === 'todo') return { since: new Date(0).toISOString(), until: null };
  return { since: arMidnight(0), until: null };
}
const maxIso = (a: string, b: string | null) => (b && b > a ? b : a);
const minIso = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);

/**
 * Base de WhatsApp: los que ya eran nodos antes de que se publicara el experimento (jugaron Drops anteriores),
 * con teléfono real. Cuenta quiénes le escribieron al bot en la ventana (por ejemplo, tocando "Quiero jugar" en un
 * envío de WATI), quiénes pidieron jugar y quiénes empezaron y terminaron este Drop.
 */
async function baseChannel(drop: { id: string; published_at: string }, since: string, until: string | null): Promise<FunnelChannel> {
  let qm = from('messaging', 'messages').select('node_id, body').eq('direction', 'in').gte('created_at', since).not('node_id', 'is', null);
  if (until) qm = qm.lt('created_at', until);
  const msgs = ((await qm.limit(5000)).data ?? []) as { node_id: string; body: string | null }[];
  let qs = from('drops', 'sessions').select('pseudonym_id, status, started_at').eq('drop_id', drop.id).gte('started_at', since);
  if (until) qs = qs.lt('started_at', until);
  const sess = ((await qs.limit(5000)).data ?? []) as { pseudonym_id: string; status: string }[];
  const ps = await chunked([...new Set(sess.map((x) => x.pseudonym_id))], 200, async (part) => ((await from('core', 'node_pseudonyms').select('node_id, pseudonym_id').in('pseudonym_id', part)).data ?? []) as any[]);
  const nodeOfPs = new Map(ps.map((x) => [x.pseudonym_id, x.node_id as string]));
  const ids = [...new Set([...msgs.map((m) => m.node_id), ...ps.map((x) => x.node_id as string)])];
  const nodes = await chunked(ids, 200, async (part) => ((await from('core', 'nodes').select('id, created_at, phone_e164').in('id', part)).data ?? []) as any[]);
  const old = new Set(nodes.filter((n) => n.created_at < drop.published_at && !String(n.phone_e164 ?? '').startsWith('+999')).map((n) => n.id as string));
  const wrote = new Set(msgs.filter((m) => old.has(m.node_id)).map((m) => m.node_id));
  const asked = new Set(msgs.filter((m) => old.has(m.node_id) && /jugar|drop/i.test(m.body ?? '')).map((m) => m.node_id));
  const started = new Set<string>(), done = new Set<string>();
  for (const x of sess) { const n = nodeOfPs.get(x.pseudonym_id); if (!n || !old.has(n)) continue; started.add(n); if (x.status === 'completed') done.add(n); }
  return {
    channel: 'base', label: 'Base de WhatsApp (ya eran nodos)', kind: 'organic', liveNow: 0,
    steps: [
      { key: 'in', label: 'Le escribieron al bot', n: wrote.size },
      { key: 'ask', label: 'Pidieron jugar ("Quiero jugar")', n: asked.size },
      { key: 'start', label: 'Empezaron el Drop', n: started.size },
      { key: 'done', label: 'Terminaron el Drop', n: done.size },
    ],
  };
}

async function chunked<T>(ids: string[], size: number, fn: (part: string[]) => Promise<T[]>) {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += size) out.push(...(await fn(ids.slice(i, i + size))));
  return out;
}

/** Saca a los que entraron por otro Drop: su link era de otro o solo jugaron otro. Sin ningún dato (recién escribió al bot), queda. */
async function onlyOfDrop<T extends { id: string }>(nodes: T[], drop: { id: string; slug: string }): Promise<T[]> {
  const ids = nodes.map((n) => n.id);
  const starts = await chunked(ids, 200, async (part) => ((await from('drops', 'join_events').select('node_id, drop_slug').eq('event', 'web_start').in('node_id', part)).data ?? []) as { node_id: string; drop_slug: string }[]);
  const ps = await chunked(ids, 200, async (part) => ((await from('core', 'node_pseudonyms').select('node_id, pseudonym_id').in('node_id', part)).data ?? []) as { node_id: string; pseudonym_id: string }[]);
  const nodeOf = new Map(ps.map((p) => [p.pseudonym_id, p.node_id]));
  const plays = await chunked(ps.map((p) => p.pseudonym_id), 200, async (part) => ((await from('drops', 'sessions').select('pseudonym_id, drop_id').in('pseudonym_id', part)).data ?? []) as { pseudonym_id: string; drop_id: string }[]);
  return ofDrop(nodes, drop, starts, plays.map((p) => ({ node_id: nodeOf.get(p.pseudonym_id) ?? '', drop_id: p.drop_id })));
}

/**
 * Embudo de un experimento (Drop): la gente nueva que llegó mientras ese Drop estaba en juego, dentro de la ventana
 * elegida. Así hoy y ayer no mezclan a los que entraron por un Drop con los que entraron por el siguiente.
 * Sin slug: el que está en juego.
 */
export async function funnelData(win: FunnelWindow = 'hoy', dropSlug?: string | null): Promise<FunnelData> {
  const at = new Date().toISOString();
  const r0 = rangeOf(win);
  const empty: FunnelData = { at, window: win, drop: null, drops: [], range: { from: r0.since, to: r0.until }, channels: [], onboardingDrop: [], cards: [], liveNow: 0, base: null };
  try {
    const { data: dropRows } = await from('drops', 'drops').select('id, slug, name, status, published_at, closes_at, config')
      .in('status', ['live', 'closed']).not('published_at', 'is', null).order('published_at', { ascending: false }).limit(12);
    const all = (dropRows ?? []) as { id: string; slug: string; name: string; status: string; published_at: string | null; closes_at: string | null; config: any }[];
    const drops: FunnelDropOption[] = all.map((d) => ({ slug: d.slug, name: d.name, status: d.status, from: d.published_at, to: d.status === 'live' ? null : d.closes_at }));
    const drop = (dropSlug ? all.find((d) => d.slug === dropSlug) : null) ?? all.find((d) => d.status === 'live') ?? all[0];
    // La ventana recortada al tiempo en juego del experimento.
    const since = drop ? maxIso(r0.since, drop.published_at) : r0.since;
    const until = drop ? minIso(r0.until, drop.status === 'live' ? null : drop.closes_at) : r0.until;
    const inline = drop?.config?.onboarding?.mode === 'inline';
    // Sin placa de inicio: se cae directo en la primera carta.
    const direct = inline && (!drop?.config?.splash || drop.config.splash.mode === 'none');
    const dropInfo = drop ? { slug: drop.slug, name: drop.name, from: drop.published_at, to: drop.status === 'live' ? null : drop.closes_at } : null;
    Object.assign(empty, { drop: dropInfo, drops, range: { from: since, to: until } });
    if (until && until <= since) return empty;
    if (drop?.published_at) empty.base = await baseChannel(drop as { id: string; published_at: string }, since, until).catch(() => null);

    let q = from('core', 'nodes')
      .select('id, acquisition_channel, nickname, created_at, birth_date, gender, province').gte('created_at', since).not('acquisition_channel', 'like', 'grupo:%')
      .not('acquisition_channel', 'in', '(panel_preview,qa)');
    if (until) q = q.lt('created_at', until);
    const { data: nodesRaw, error } = await q.order('created_at').limit(5000);
    if (error) return { ...empty, error: error.message };
    const everyone = (nodesRaw ?? []) as { id: string; acquisition_channel: string | null; nickname: string | null; created_at: string; birth_date: string | null; gender: string | null; province: string | null }[];
    // Con más de un Drop en juego, cada persona cuenta en el que abrió (el link del anuncio lo dice) o en el que jugó.
    const nodes = drop ? await onlyOfDrop(everyone, drop) : everyone;
    const ids = nodes.map((n) => n.id);
    if (!ids.length) return empty;

    const events = await chunked(ids, 200, async (part) => ((await from('drops', 'funnel_events').select('node_id, step, detail, created_at').in('node_id', part)).data ?? []) as any[]);
    const pseus = await chunked(ids, 200, async (part) => ((await from('core', 'node_pseudonyms').select('node_id, pseudonym_id').in('node_id', part)).data ?? []) as any[]);
    const nodeOfPs = new Map(pseus.map((p) => [p.pseudonym_id, p.node_id]));
    const sessionsAll = drop ? await chunked(pseus.map((p) => p.pseudonym_id), 200, async (part) => ((await from('drops', 'sessions').select('id, pseudonym_id, status, position, drop_version, started_at, completed_at').eq('drop_id', drop.id).in('pseudonym_id', part)).data ?? []) as any[]) : [];
    const sessByNode = new Map(sessionsAll.map((s) => [nodeOfPs.get(s.pseudonym_id), s]));
    const lastAnswer = new Map<string, string>();
    const answers = await chunked(sessionsAll.filter((s) => s.status !== 'completed').map((s) => s.id), 200, async (part) => ((await from('drops', 'answers').select('session_id, created_at').in('session_id', part)).data ?? []) as any[]);
    for (const a of answers) if (!lastAnswer.has(a.session_id) || a.created_at > lastAnswer.get(a.session_id)!) lastAnswer.set(a.session_id, a.created_at);
    const claimers = new Set((await chunked(ids, 200, async (part) => ((await from('messaging', 'messages').select('node_id').eq('direction', 'out').eq('purpose', 'web_claim').in('node_id', part)).data ?? []) as any[])).map((m) => m.node_id));

    const ev = new Map<string, Set<string>>();
    const lastOnb = new Map<string, { detail: string; at: string }>();
    const lastSeen = new Map<string, string>();
    for (const e of events) {
      if (!ev.has(e.node_id)) ev.set(e.node_id, new Set());
      ev.get(e.node_id)!.add(e.step);
      if (e.step === 'onb_step' && (!lastOnb.has(e.node_id) || e.created_at > lastOnb.get(e.node_id)!.at)) lastOnb.set(e.node_id, { detail: e.detail, at: e.created_at });
      if (!lastSeen.has(e.node_id) || e.created_at > lastSeen.get(e.node_id)!) lastSeen.set(e.node_id, e.created_at);
    }
    const now = Date.now();
    const recent = (iso?: string, min = 3) => Boolean(iso && now - new Date(iso).getTime() < min * 60_000);
    const isLive = (n: (typeof nodes)[number]) => {
      const s = sessByNode.get(n.id);
      if (s && s.status === 'started') return recent(lastAnswer.get(s.id) ?? s.started_at);
      return !n.nickname && recent(lastSeen.get(n.id) ?? n.created_at);
    };

    const groups = new Map<string, typeof nodes>();
    for (const n of nodes) { const c = n.acquisition_channel ?? 'sin canal'; if (!groups.has(c)) groups.set(c, []); groups.get(c)!.push(n); }
    const channels: FunnelChannel[] = [...groups.entries()].sort((a, b) => b[1].length - a[1].length).map(([channel, list]) => {
      const has = (n: (typeof nodes)[number], s: string) => ev.get(n.id)?.has(s) ?? false;
      const onboarded = (n: (typeof nodes)[number]) => Boolean(n.nickname) || has(n, 'onb_done');
      const started = (n: (typeof nodes)[number]) => sessByNode.has(n.id);
      const done = (n: (typeof nodes)[number]) => sessByNode.get(n.id)?.status === 'completed';
      const card1 = (n: (typeof nodes)[number]) => firstCard(ev.get(n.id), Number(sessByNode.get(n.id)?.position ?? 0));
      const count = (f: (n: (typeof nodes)[number]) => boolean) => list.filter(f).length;
      const first = channel === 'ads:whatsapp-jugar' || channel === 'whatsapp' ? 'Escribieron al bot' : 'Abrieron el link';
      return {
        channel, label: channelLabel(channel), kind: channelKind(channel), liveNow: count(isLive),
        steps: direct ? [
          { key: 'in', label: first, n: list.length },
          { key: 'card', label: 'Vieron la primera carta', meta: 'ViewContent', n: count((n) => card1(n).seen) },
          { key: 'touch', label: 'La tocaron', n: count((n) => card1(n).touched) },
          { key: 'first', label: 'La contestaron', n: count((n) => card1(n).answered) },
          { key: 'onb', label: 'Completaron edad, zona y género', meta: 'CompleteRegistration', n: count(onboarded) },
          { key: 'done', label: 'Terminaron el Drop', meta: 'Lead', n: count(done) },
          { key: 'claim', label: 'Reclamaron por WhatsApp', n: count((n) => claimers.has(n.id)) },
        ] : inline ? [
          // Onboarding intercalado: edad, zona y género se contestan adentro del Drop, después de empezarlo.
          { key: 'in', label: first, n: list.length },
          { key: 'intro', label: 'Vieron la placa', meta: 'ViewContent', n: count((n) => has(n, 'intro_view') || has(n, 'intro_enter') || started(n)) },
          { key: 'enter', label: 'Tocaron ENTRO', n: count((n) => has(n, 'intro_enter') || started(n)) },
          { key: 'start', label: 'Empezaron el Drop', n: count(started) },
          { key: 'onb', label: 'Completaron edad, zona y género', meta: 'CompleteRegistration', n: count(onboarded) },
          { key: 'done', label: 'Terminaron el Drop', meta: 'Lead', n: count(done) },
          { key: 'claim', label: 'Reclamaron por WhatsApp', n: count((n) => claimers.has(n.id)) },
        ] : [
          { key: 'in', label: first, n: list.length },
          { key: 'intro', label: 'Vieron la placa', meta: 'ViewContent', n: count((n) => has(n, 'intro_view') || has(n, 'intro_enter') || onboarded(n)) },
          { key: 'enter', label: 'Tocaron ENTRO', n: count((n) => has(n, 'intro_enter') || onboarded(n)) },
          { key: 'onb', label: 'Terminaron el onboarding', meta: 'CompleteRegistration', n: count(onboarded) },
          { key: 'start', label: 'Empezaron el Drop', n: count(started) },
          { key: 'done', label: 'Terminaron el Drop', meta: 'Lead', n: count(done) },
          { key: 'claim', label: 'Reclamaron por WhatsApp', n: count((n) => claimers.has(n.id)) },
        ],
      };
    });

    // Onboarding: dónde se fueron los que no lo terminaron.
    const order = ['intro', 'single', 'nickname', 'age', 'gender', 'location', 'closing'];
    const reachedOnb = new Map<string, number>(), leftOnb = new Map<string, number>();
    // Las pruebas internas no cuentan en el detalle del onboarding ni carta por carta.
    const real = nodes.filter((n) => channelKind(n.acquisition_channel ?? '') !== 'internal');
    const realIds = new Set(real.map((n) => n.id));
    for (const n of real) {
      const last = lastOnb.get(n.id);
      if (!last) continue;
      const idx = order.indexOf(last.detail);
      for (let i = 0; i <= Math.max(idx, 0); i++) reachedOnb.set(order[i], (reachedOnb.get(order[i]) ?? 0) + 1);
      if (!n.nickname && !ev.get(n.id)?.has('onb_done') && !recent(last.at, 10)) leftOnb.set(last.detail, (leftOnb.get(last.detail) ?? 0) + 1);
    }
    let onboardingDrop = order.filter((s) => reachedOnb.has(s)).map((s) => ({ step: s, label: ONB_LABELS[s] ?? s, reached: reachedOnb.get(s) ?? 0, leftHere: leftOnb.get(s) ?? 0 }));
    if (inline) {
      // Intercalado: de los que empezaron el Drop, cuántos contestaron cada dato (antes de las escenas 3, 7 y 11).
      const startedReal = real.filter((n) => sessByNode.has(n.id));
      const sessOf = (n: (typeof nodes)[number]) => sessByNode.get(n.id);
      const gone = (n: (typeof nodes)[number]) => { const x = sessOf(n); return Boolean(x && x.status !== 'completed' && !recent(lastAnswer.get(x.id) ?? x.started_at, 10)); };
      // Antes de qué escena va cada dato: lo dice el Drop (config.onboarding.before); sin eso, como en el Drop 03.
      const before = { age: 3, zone: 7, gender: 11, ...(drop?.config?.onboarding?.before ?? {}) } as Record<string, number>;
      const row = (step: string, label: string, ok: (n: (typeof nodes)[number]) => boolean, before: number) => ({
        step, label, reached: startedReal.filter((n) => ok(n) || Number(sessOf(n)?.position ?? 0) >= before).length,
        leftHere: startedReal.filter((n) => !ok(n) && gone(n) && Number(sessOf(n)?.position ?? 0) === before).length,
      });
      onboardingDrop = [
        row('age', `Edad (antes de la escena ${before.age})`, (n) => Boolean(n.birth_date), before.age - 1),
        row('zone', `Zona (antes de la escena ${before.zone})`, (n) => Boolean(n.province), before.zone - 1),
        row('gender', `Género (antes de la escena ${before.gender})`, (n) => Boolean(n.gender), before.gender - 1),
      ];
    }

    // Drop: carta por carta.
    let cards: FunnelData['cards'] = [];
    if (drop) {
      const { data: dq } = await from('drops', 'drop_questions').select('position, questions(label, content)').eq('drop_id', drop.id).eq('enabled', true).order('position');
      const list = (dq ?? []) as any[];
      const sessions = sessionsAll.filter((x) => realIds.has(nodeOfPs.get(x.pseudonym_id)));
      cards = list.map((c, i) => {
        const text = String(c.questions?.content?.text ?? c.questions?.content?.prompt ?? c.questions?.label ?? `Carta ${i + 1}`);
        // Dónde le tocó esta carta a cada partida: si el orden cambió con el Drop en juego, no es el mismo para todas.
        const at = (s: any) => placeIn(drop.config, Number(s.drop_version), String(c.questions?.label ?? ''), i);
        const reached = sessions.filter((s) => s.status === 'completed' || Number(s.position) >= at(s)).length;
        const leftHere = sessions.filter((s) => s.status !== 'completed' && Number(s.position) === at(s) && !recent(lastAnswer.get(s.id) ?? s.started_at, 10)).length;
        return { position: i, label: text.length > 70 ? text.slice(0, 68) + '…' : text, reached, leftHere };
      });
    }

    return { ...empty, channels, onboardingDrop, cards, liveNow: channels.filter((c) => c.kind !== 'internal').reduce((t, c) => t + c.liveNow, 0) };
  } catch (e) {
    return { ...empty, error: e instanceof Error ? e.message : String(e) };
  }
}
