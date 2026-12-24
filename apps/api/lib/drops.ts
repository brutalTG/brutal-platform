import 'server-only';
import { drop04Profile, type Drop04Profile } from './drop04';
import { env } from './env';
import { from, must } from './db';
import { newCode, sha256, signToken, verifyToken } from './crypto';
import { HttpError } from './http';
import { isCrawler, ageGate, inlineOnboarding, profileNeed, profileUpdate,
  ageAllowed, applyDetector, birthDateFromAge, clubShares, marketOutcomes, marketPayout, settleMarket, cleanNickname, cleanSource, cleanTypedAnswer, refSource, computeClaim, guestPhone, joinConfig, consistencyOf, detectorConfig, detectorLabel, detectorOutcome, detectorReason, voiceScript, displayReward, firstCardDraw, hiloLadder, hiloMode, hiloStep, hiloView, winningDraw, multiplierFor, normalizeWallet, observationOf, parseLocation, POLICY,
  resolveReward, sceneTickets, sessionMultiplier, cleanDropSlug, directEntry, orderForVersion, pickDrop, REFERRAL_TICKETS, claimPrefill, cleanReferral, isGuestPhone, newClaimCode, newReferralCode, webChannel, whatsappUrl, prizeInfo, type WebClaimReply, type AnswerBody, type DetectorItem, type DetectorResult, type DetectorVerdictOut, type Hand, type HiloAction, type VoiceAnswer,
} from './drops-game';
import { countFillers, parseAnswer } from './game';
import { db } from './db';
import { stt, tts, wordFeatures } from './elevenlabs';
import { notifyReferrer } from './messaging';

// API del reproductor de Drops (traído del sandbox). Mismo contrato que el servidor viejo,
// sobre la base nueva: nodos en core, señal en signal.observations, tickets y plata en economy.ledger.

// ---------- Acceso: links personales por WhatsApp ----------
// El link es drops.brutal.lat/a/<código>. El reproductor lo canjea por un token firmado (id del link + vencimiento).
// Cada pedido vuelve a mirar el link: si se revoca, deja de servir en el momento.

export type Access = { linkId: string; nodeId: string; purpose: 'onboarding' | 'drop'; destination: 'onboarding' | 'drop' | 'profile'; dropSlug: string | null; expiresAt: string; test: boolean };

const CODE_RE = /^[a-z2-9]{16,40}$/;

/** Crea un link personal. purpose onboarding = completar el perfil; drop = jugar (o ver el perfil). */
export async function createDropsLink(nodeId: string, opts: { purpose: 'onboarding' | 'drop'; destination?: 'drop' | 'profile'; dropSlug?: string | null; hours?: number; test?: boolean; opened?: boolean }) {
  const code = newCode();
  const now = new Date().toISOString();
  const hours = Math.min(168, Math.max(1, opts.hours ?? 48));
  const destination = opts.purpose === 'onboarding' ? 'onboarding' : opts.destination ?? 'drop';
  const link = await must(from('core', 'access_links').insert({
    code_hash: await sha256(code), app_slug: 'drops', purpose: opts.test ? 'test' : opts.purpose === 'onboarding' ? 'onboarding' : 'activity',
    node_id: nodeId, target_type: destination, target_id: opts.dropSlug ?? null, max_uses: 50,
    expires_at: new Date(Date.now() + hours * 3600_000).toISOString(),
    // Entró en el mismo pedido que creó el link: ya cuenta como abierto.
    ...(opts.opened ? { uses: 1, first_opened_at: now, last_opened_at: now } : {}),
  }).select('id').single(), 'crear link de Drops') as { id: string };
  return { url: `${env.dropsOrigin}/a/${code}`, code, id: link.id, hours };
}

function accessOf(link: any): Access {
  const destination = (['onboarding', 'drop', 'profile'].includes(link.target_type) ? link.target_type : link.purpose === 'onboarding' ? 'onboarding' : 'drop') as Access['destination'];
  return {
    linkId: link.id, nodeId: link.node_id, purpose: destination === 'onboarding' ? 'onboarding' : 'drop', destination,
    // El link del onboarding también puede venir atado a un Drop (con dos en juego, cada anuncio lleva al suyo).
    dropSlug: ['drop', 'onboarding'].includes(link.target_type) ? link.target_id ?? null : null, expiresAt: link.expires_at, test: link.purpose === 'test',
  };
}

async function linkById(id: string) {
  const link = await must(from('core', 'access_links').select('id, node_id, app_slug, purpose, target_type, target_id, uses, max_uses, expires_at, revoked_at, first_opened_at')
    .eq('id', id).maybeSingle(), 'link') as any;
  if (!link || link.app_slug !== 'drops' || link.revoked_at || Date.parse(link.expires_at) < Date.now() || !link.node_id) return null;
  return link;
}

/** Canjea el código del link de WhatsApp por el token de la sesión. */
export async function exchangeCode(code: string) {
  if (!CODE_RE.test(code)) throw new HttpError(404, 'invalid_link', 'El link no es válido.');
  const link = await must(from('core', 'access_links').select('id, node_id, app_slug, purpose, target_type, target_id, uses, max_uses, expires_at, revoked_at, first_opened_at')
    .eq('code_hash', await sha256(code)).eq('app_slug', 'drops').maybeSingle(), 'link') as any;
  if (!link || link.revoked_at || !link.node_id) throw new HttpError(404, 'invalid_link', 'El link no es válido. Pedí uno nuevo por WhatsApp.');
  if (Date.parse(link.expires_at) < Date.now()) throw new HttpError(410, 'expired_link', 'El link venció. Escribí por WhatsApp y te llega otro.');
  if (link.uses >= link.max_uses) throw new HttpError(410, 'used_link', 'Este link ya se usó demasiadas veces. Pedí otro por WhatsApp.');
  const now = new Date().toISOString();
  await from('core', 'access_links').update({ uses: link.uses + 1, last_opened_at: now, ...(link.first_opened_at ? {} : { first_opened_at: now }) }).eq('id', link.id);
  const hours = Math.max(0.1, (Date.parse(link.expires_at) - Date.now()) / 3600_000);
  const a = accessOf(link);
  return { token: await signToken(env.sessionSecret, link.id, hours), purpose: a.purpose, destination: a.destination, expiresAt: link.expires_at };
}

export async function accessFrom(req: Request, purpose?: 'onboarding' | 'drop'): Promise<Access> {
  const v = await verifyToken(env.sessionSecret, req.headers.get('x-brutal-access-token'));
  const link = v ? await linkById(v.sessionId) : null;
  if (!link) throw new HttpError(401, 'invalid_access', 'Missing or invalid access link');
  const a = accessOf(link);
  if (purpose && a.purpose !== purpose) throw new HttpError(403, 'wrong_purpose', 'This link is for a different part of BRUTAL');
  return a;
}

// ---------- Link de grupo: un link, muchos jugadores ----------
/**
 * Entra alguien por el link del grupo con su apodo. Se crea un nodo de prueba (teléfono inventado +999…,
 * canal `grupo:<drop>`) y se le da su link personal al Drop. Sin onboarding: solo el apodo.
 */
export async function joinGroup(b: { code?: unknown; nickname?: unknown; client?: unknown; source?: unknown }) {
  const code = String(b.code ?? '').trim().toLowerCase();
  const nickname = cleanNickname(b.nickname);
  if (!nickname) throw new HttpError(400, 'bad_nickname', 'Poné un apodo de 2 a 20 letras.');
  const live = await must(from('drops', 'drops').select('id, slug, name, config').eq('status', 'live'), 'drops en juego') as any[];
  const d = live.find((x) => joinConfig(x.config?.join)?.code === code);
  const cfg = d ? joinConfig(d.config.join)! : null;
  if (!d || !cfg) throw new HttpError(404, 'invalid_link', 'Este link no existe o ya cerró.');
  if (!cfg.open) throw new HttpError(410, 'closed', 'Este Drop ya cerró.');
  const channel = `grupo:${d.slug}`;
  const { count } = await from('core', 'nodes').select('id', { count: 'exact', head: true }).eq('acquisition_channel', channel);
  if ((count ?? 0) >= cfg.max) throw new HttpError(410, 'full', 'Ya entraron todos los lugares de este Drop.');
  let nodeId: string | null = null;
  for (let i = 0; i < 3 && !nodeId; i++) {
    const { data, error } = await from('core', 'nodes').insert({
      phone_e164: guestPhone(), status: 'active', nickname, acquisition_channel: channel, last_active_at: new Date().toISOString(),
    }).select('id').single();
    if (!error) nodeId = (data as any).id;
    else if (!/duplicate/i.test(error.message)) throw new Error(`nodo de grupo: ${error.message}`);
  }
  if (!nodeId) throw new Error('nodo de grupo: no se pudo crear');
  const link = await createDropsLink(nodeId, { purpose: 'drop', dropSlug: d.slug, hours: 72 });
  await from('drops', 'join_events').insert({ drop_slug: d.slug, event: 'joined', node_id: nodeId, client_id: clientId(b.client), source: cleanSource(b.source) });
  return { ok: true, url: link.url, code: link.code, drop: d.name, nickname, ref: refSource(nodeId) };
}

const clientId = (raw: unknown) => { const s = String(raw ?? '').toLowerCase(); return /^[a-z0-9-]{8,64}$/.test(s) ? s : null; };

/** Alguien abrió el link de grupo (todavía no puso apodo). Para el embudo. */
export async function joinOpened(b: { code?: unknown; client?: unknown; source?: unknown }, userAgent: string | null) {
  const code = String(b.code ?? '').trim().toLowerCase();
  const live = await must(from('drops', 'drops').select('slug, config').eq('status', 'live'), 'drops en juego') as any[];
  const d = live.find((x) => joinConfig(x.config?.join)?.code === code);
  if (!d) return { ok: false };
  await from('drops', 'join_events').insert({ drop_slug: d.slug, event: 'open', client_id: clientId(b.client), user_agent: userAgent?.slice(0, 300) ?? null, source: cleanSource(b.source) });
  return { ok: true };
}

/** Un jugador tocó "pasáselo a alguien". `source` es su código de reenvío. */
export async function joinShared(b: { code?: unknown; client?: unknown; source?: unknown }) {
  const code = String(b.code ?? '').trim().toLowerCase();
  const live = await must(from('drops', 'drops').select('slug, config').eq('status', 'live'), 'drops en juego') as any[];
  const d = live.find((x) => joinConfig(x.config?.join)?.code === code);
  if (!d) return { ok: false };
  await from('drops', 'join_events').insert({ drop_slug: d.slug, event: 'shared', client_id: clientId(b.client), source: cleanSource(b.source) });
  return { ok: true };
}

// ---------- Nodo ----------
type Node = { id: string; status: string; acquisition_channel?: string | null; nickname: string | null; age: number | null; is_minor: boolean; adult_verified: boolean; province: string | null; gender?: string | null; birth_date: string | null; pseudonym_id: string };

async function nodeOf(nodeId: string): Promise<Node> {
  const [n, f, ps] = await Promise.all([
    must(from('core', 'nodes').select('id, status, acquisition_channel, nickname, birth_date, province, gender, city').eq('id', nodeId).maybeSingle(), 'nodo') as Promise<any>,
    must(from('core', 'node_facts').select('age, is_minor').eq('id', nodeId).maybeSingle(), 'datos del nodo') as Promise<any>,
    must(from('core', 'node_pseudonyms').select('pseudonym_id').eq('node_id', nodeId).maybeSingle(), 'seudónimo') as Promise<any>,
  ]);
  if (!n) throw new HttpError(404, 'node_not_found', 'Node not found');
  if (!ps) throw new Error('seudónimo: el nodo no tiene');
  // Plata solo a mayores verificados: sin edad cargada (ej. jugadores del link de grupo) no se acredita efectivo.
  return { ...n, age: f?.age ?? null, is_minor: Boolean(f?.is_minor), adult_verified: f?.is_minor === false, pseudonym_id: ps.pseudonym_id };
}

const playable = (n: Node, test: boolean) => test || ['active', 'pending'].includes(n.status);
// El apodo es opcional (el onboarding de una pantalla no lo pide): alcanza con edad y zona.
const onboarded = (n: Node) => Boolean(n.birth_date && n.province);

export async function accessContext(a: Access) {
  const n = await nodeOf(a.nodeId);
  if (a.purpose === 'onboarding') return { ok: true, purpose: 'onboarding', expiresAt: a.expiresAt, phoneLast4: null, isTest: a.test };
  return { ok: true, purpose: 'drop', expiresAt: a.expiresAt, nodeId: n.id, nickname: n.nickname, dropId: a.dropSlug, isMinor: n.is_minor, isTest: a.test };
}

// ---------- Drop activo ----------
type Q = { id: string; format: string; label: string; content: Record<string, any>; card_type: string; signal_pair_id: string | null; timer_s: number | null;
  reward_cash_usd: number; reward_tickets: number; reward_minor_tickets: number | null; min_latency_ms: number };
type DQ = { question_id: string; position: number; enabled: boolean; reward_cash_usd: number | null; reward_tickets: number | null; reward_minor_tickets: number | null; questions: Q };
type DropRow = { id: string; slug: string; name: string; status: string; config: any; version: number; study_id: string | null; season_id: string | null; published_at: string | null };

async function dropFor(a: Access): Promise<DropRow | null> {
  let q = from('drops', 'drops').select('id, slug, name, status, config, version, study_id, season_id, published_at');
  if (a.dropSlug) q = q.eq('slug', a.dropSlug);
  if (!(a.test && a.dropSlug)) q = q.eq('status', 'live');
  const rows = await must(q.order('published_at', { ascending: false, nullsFirst: false }).limit(1), 'drop') as DropRow[];
  // El link del onboarding quedó atado a un Drop que ya cerró: sigue con el último publicado.
  if (!rows[0] && a.dropSlug && a.purpose === 'onboarding') return dropFor({ ...a, dropSlug: null });
  return rows[0] ?? null;
}

/** Los Drops en juego (puede haber más de uno), el último publicado primero. */
async function liveDrops(): Promise<DropRow[]> {
  return must(from('drops', 'drops').select('id, slug, name, status, config, version, study_id, season_id, published_at')
    .eq('status', 'live').order('published_at', { ascending: false, nullsFirst: false }), 'drops en juego') as Promise<DropRow[]>;
}

/**
 * Qué Drop le toca a alguien que entra sin elegir uno (el bot, el onboarding): el último publicado que no terminó.
 * Si ya jugó todos, el último. null si no hay ninguno en juego.
 */
export async function dropForNode(nodeId: string): Promise<DropRow | null> {
  const live = await liveDrops();
  if (live.length < 2) return live[0] ?? null;
  const ps = await must(from('core', 'node_pseudonyms').select('pseudonym_id').eq('node_id', nodeId).single(), 'seudónimo') as { pseudonym_id: string };
  const done = await must(from('drops', 'sessions').select('drop_id').eq('pseudonym_id', ps.pseudonym_id).eq('status', 'completed').in('drop_id', live.map((d) => d.id)), 'partidas') as { drop_id: string }[];
  return pickDrop(live, done.map((x) => x.drop_id));
}

async function cardsOf(dropId: string): Promise<DQ[]> {
  const rows = await must(from('drops', 'drop_questions')
    .select('question_id, position, enabled, reward_cash_usd, reward_tickets, reward_minor_tickets, questions(id, format, label, content, card_type, signal_pair_id, timer_s, reward_cash_usd, reward_tickets, reward_minor_tickets, min_latency_ms)')
    .eq('drop_id', dropId).eq('enabled', true).order('position'), 'cartas') as any[];
  return rows.filter((r) => r.questions) as DQ[];
}

const rewardOf = (c: DQ) => ({
  cash: Number(c.reward_cash_usd ?? c.questions.reward_cash_usd ?? 0),
  tickets: Number(c.reward_tickets ?? c.questions.reward_tickets ?? 0),
  minor: c.reward_minor_tickets ?? c.questions.reward_minor_tickets ?? null,
});

/** Predicción: arma opciones, premio y el texto de la carta a la que apunta (content.ref = su etiqueta). */
function marketContent(content: Record<string, any>, cards: DQ[]): Record<string, any> {
  const ref = cards.find((c) => c.questions.label === content.ref)?.questions;
  const options: unknown[] = Array.isArray(ref?.content?.options) ? ref!.content.options : [];
  const outcomes = marketOutcomes(content, options);
  return { ...content, outcomes, options: outcomes.map((o) => o.label), payout: marketPayout(content), refText: ref?.content?.text ?? null, refQuestionId: ref?.id ?? null };
}

/** Cómo contestó el club la carta de referencia: respuestas reales + el club simulado, en %. */
async function clubOf(m: Record<string, any>) {
  const counts = m.outcomes.map(() => 0);
  if (m.refQuestionId) {
    const real = await must(from('signal', 'observations').select('value').eq('stimulus_id', m.refQuestionId).eq('kind', 'choice').eq('quality', 'valid').limit(20000), 'club') as any[];
    for (const r of real) { const i = Number(r.value?.index); if (Number.isInteger(i) && i >= 0 && i < counts.length) counts[i] += 1; }
  }
  return clubShares(counts, m.sim, m.simPlayers ?? 0);
}

async function marketResult(position: number, m: Record<string, any>, outcomeIndex: number) {
  const shares = await clubOf(m);
  const r = settleMarket({ outcome_index: outcomeIndex }, shares, m.payout);
  return {
    position, text: m.text, outcome: m.outcomes[outcomeIndex]?.label ?? null, winner: m.outcomes[r.winner]?.label ?? null,
    shares: m.outcomes.map((o: { label: string }, i: number) => ({ label: o.label, pct: shares[i] })), won: r.won, payout: r.payout, net: r.net,
  };
}

/**
 * El resultado de una predicción apenas se contesta (la pantalla siguiente lo muestra).
 * Queda congelado en la partida: al cerrar se usa el mismo, aunque después haya jugado más gente.
 */
export async function resolveMarket(a: Access, body: { session_id?: string; position?: unknown; outcome_index?: unknown }) {
  const { s, d } = await ownedSession(a, body.session_id);
  if (s.status !== 'started') throw new HttpError(409, 'session_not_active', 'Session is not active');
  const position = Number(body.position), idx = Number(body.outcome_index);
  const cards = await cardsOf(d.id);
  const card = cards[position];
  if (!card || card.questions.format !== 'market') throw new HttpError(400, 'not_a_market', 'No es una predicción');
  const m = marketContent(card.questions.content ?? {}, cards);
  if (!Number.isInteger(idx) || idx < 0 || idx >= m.outcomes.length) throw new HttpError(400, 'invalid_outcome', 'Opción inválida');
  const row = await must(from('drops', 'sessions').select('markets').eq('id', s.id).single(), 'partida') as { markets: any[] | null };
  const frozen = (row.markets ?? []).find((x) => x.position === position);
  if (frozen) return { ok: true, ...frozen };
  const r = await marketResult(position, m, idx);
  await from('drops', 'sessions').update({ markets: [...(row.markets ?? []), r] }).eq('id', s.id).eq('status', 'started');
  return { ok: true, ...r };
}

/** Cada predicción de esta partida, resuelta: la congelada al contestar o, si no hay, la de ahora. */
async function settleMarkets(sessionId: string, cards: DQ[]) {
  const bets = await must(from('signal', 'observations').select('position, value').eq('session_id', sessionId).eq('kind', 'bet'), 'apuestas') as any[];
  const row = await must(from('drops', 'sessions').select('markets').eq('id', sessionId).single(), 'partida') as { markets: any[] | null };
  const out: Record<string, unknown>[] = [];
  for (const b of bets) {
    const card = cards[b.position];
    if (!card || card.questions.format !== 'market') continue;
    const m = marketContent(card.questions.content ?? {}, cards);
    const frozen = (row.markets ?? []).find((x) => x.position === b.position && x.outcome === b.value.outcome);
    out.push(frozen ?? await marketResult(b.position, m, b.value.outcome_index));
  }
  return out;
}

/** El Drop tal como lo espera el reproductor (dbToPlayableDrop del sandbox). */
function playableDrop(d: DropRow, cards: DQ[], node: Node) {
  const cfg = d.config ?? {};
  return {
    id: d.slug,
    name: d.name,
    version: d.version,
    timeoutMessage: cfg.timeoutMessage ?? 'Brutal eligió por vos.',
    multiplierCheckpoints: cfg.multiplierCheckpoints ?? {},
    reveal: cfg.reveal ?? { title: '', description: '', archetypes: [] },
    ...(cfg.splash ? { splash: cfg.splash } : {}),
    // Drop que es una sola experiencia (Drop 03): la página que corre todas las escenas.
    ...(cfg.experience?.src ? { experience: { src: String(cfg.experience.src), ...(/^#[0-9a-f]{6}$/i.test(cfg.experience.background ?? '') ? { background: cfg.experience.background } : {}) } } : {}),
    // Onboarding intercalado: qué datos del perfil pregunta el Drop entre escenas (a los nodos de WhatsApp, nada).
    ...(inlineOnboarding(cfg) ? { profileNeed: profileNeed(node) } : {}),
    // La edad ya cargada: la experiencia la usa en el texto (Drop 04: "terminás de pagar a los…") sin volver a preguntarla.
    ...(inlineOnboarding(cfg) && node.age != null ? { profileAge: node.age } : {}),
    ...(detectorConfig(cfg.detector) ? { detector: detectorConfig(cfg.detector) } : {}),
    questions: cards.map((c) => {
      const q = c.questions;
      const base = q.format === 'market' ? marketContent(q.content ?? {}, cards) : (q.content ?? {});
      // El club simulado y la referencia interna no viajan al teléfono.
      const { profileEnrichment: _p, minorReward: _m, reward: _r, sim: _s, simPlayers: _sp, prices: _pr, stakes: _st, volume: _v, outcomes: _o, ref: _rf, refQuestionId: _rq, bonus: _b, ...content } = base;
      const reward = displayReward(resolveReward(rewardOf(c), node.is_minor));
      return {
        questionId: q.id,
        // La etiqueta identifica la carta aunque cambie de lugar o se apaguen otras (las reglas del perfil la usan).
        ...(q.label ? { label: q.label } : {}),
        type: q.format,
        ...content,
        timer: q.format === 'dead_drop' ? 0 : content.timer ?? q.timer_s ?? 15,
        ...(reward ? { reward } : {}),
        ...(q.signal_pair_id ? { signalPairId: q.signal_pair_id } : {}),
        cardType: content.cardType ?? q.card_type,
      };
    }),
  };
}

export async function activeDrop(a: Access) {
  const node = await nodeOf(a.nodeId);
  if (!playable(node, a.test)) throw new HttpError(403, 'not_authorized', 'Not authorized');
  const d = await dropFor(a);
  if (!d) throw new HttpError(404, 'no_active_drop', 'No active drop');
  if (!ageGate(d.config, node.age)) throw new HttpError(403, 'age_restricted', 'Este Drop es para mayores de edad');
  const [cards, session] = await Promise.all([cardsOf(d.id), sessionOf(node.pseudonym_id, d.id)]);
  if (!cards.length) throw new HttpError(404, 'no_questions', 'Active drop has no questions for this user');
  return playableDrop(d, orderForVersion(cards, d.config, session?.drop_version ?? d.version), node);
}

async function sessionOf(pseudonymId: string, dropId: string) {
  return must(from('drops', 'sessions').select('id, drop_version, status, position, multiplier, claimed_at, started_at').eq('pseudonym_id', pseudonymId).eq('drop_id', dropId).maybeSingle(), 'sesión') as Promise<any>;
}

/** Puerta de entrada: si puede jugar, si ya terminó, si está en espera. */
export async function gate(a: Access) {
  let node: Node;
  try { node = await nodeOf(a.nodeId); } catch { return { status: 'unregistered' }; }
  if (!a.test && ['blocked', 'archived'].includes(node.status)) return { status: 'denied', reason: 'blocked' };
  if (!a.test && node.status === 'waitlisted') return { status: 'denied', reason: 'pending' };
  const d = await dropFor(a);
  if (d && !ageGate(d.config, node.age)) return { status: 'denied', reason: 'age' };
  if (d && !a.test) {
    const s = await sessionOf(node.pseudonym_id, d.id);
    if (s?.claimed_at) return { status: 'completed' };
  }
  return { status: 'granted', node_id: node.id, nickname: node.nickname, isMinor: node.is_minor, isTest: a.test };
}

// ---------- Partida ----------
const insertSession = (pseudonymId: string, d: DropRow, device: unknown) => from('drops', 'sessions').insert({
  pseudonym_id: pseudonymId, drop_id: d.id, drop_version: d.version, status: 'started', position: 0, multiplier: 1,
  device: typeof device === 'object' && device ? device : {},
}).select('id').single();

export async function startSession(a: Access, body: { drop_id?: string; device?: unknown }) {
  if (!body.drop_id) throw new HttpError(400, 'drop_id_required', 'drop_id required');
  if (a.dropSlug && a.dropSlug !== body.drop_id) throw new HttpError(403, 'wrong_drop', 'Access link is for a different drop');
  const node = await nodeOf(a.nodeId);
  if (!playable(node, a.test)) throw new HttpError(403, 'not_authorized', 'Not authorized');
  const d = await dropFor({ ...a, dropSlug: body.drop_id });
  if (!d) throw new HttpError(404, 'drop_not_active', 'Drop is not active');
  const cards = await cardsOf(d.id);
  if (!cards.length) throw new HttpError(404, 'no_questions', 'Drop has no questions for this node');
  await from('core', 'nodes').update({ last_active_at: new Date().toISOString() }).eq('id', node.id);
  const existing = await sessionOf(node.pseudonym_id, d.id);
  if (existing && a.test && (existing.status === 'completed' || existing.claimed_at)) {
    // Link de prueba del panel: cada vez se juega de nuevo desde cero.
    await must(from('drops', 'sessions').delete().eq('id', existing.id), 'borrar partida de prueba');
  } else if (existing) {
    if (existing.status === 'completed' || existing.claimed_at) throw new HttpError(409, 'already_completed', 'Already completed');
    return { session_id: existing.id, resumed: true, current_index: existing.position };
  }
  const { data, error } = await insertSession(node.pseudonym_id, d, body.device);
  if (error) {
    // Dos pestañas a la vez: la otra ya la creó.
    const again = await sessionOf(node.pseudonym_id, d.id);
    if (again) return { session_id: again.id, resumed: true, current_index: again.position };
    throw new Error(`sesión: ${error.message}`);
  }
  return { session_id: (data as any).id, resumed: false, current_index: 0 };
}

async function ownedSession(a: Access, sessionId: unknown) {
  if (typeof sessionId !== 'string' || !/^[0-9a-f-]{36}$/.test(sessionId)) throw new HttpError(400, 'session_required', 'session_id required');
  const node = await nodeOf(a.nodeId);
  const s = await must(from('drops', 'sessions').select('id, pseudonym_id, drop_id, drop_version, status, position, multiplier, claimed_at, started_at').eq('id', sessionId).maybeSingle(), 'sesión') as any;
  if (!s || s.pseudonym_id !== node.pseudonym_id) throw new HttpError(409, 'session_not_active', 'Session is not active');
  const d = await must(from('drops', 'drops').select('id, slug, name, status, config, version, study_id, season_id, published_at').eq('id', s.drop_id).single(), 'drop') as DropRow;
  return { node, s, d };
}

export async function recordResponse(a: Access, body: AnswerBody & { session_id?: string; drop_id?: string; question_id?: string; position_in_drop?: number; latency_ms?: number | null; multiplier_at_position?: number }) {
  if (!body.session_id || !body.question_id) throw new HttpError(400, 'bad_request', 'session_id and question_id required');
  const { node, s, d } = await ownedSession(a, body.session_id);
  if (!playable(node, a.test)) throw new HttpError(403, 'not_authorized', 'Not authorized');
  if (s.status !== 'started') throw new HttpError(409, 'session_not_active', 'Session is not active');
  if (body.drop_id && body.drop_id !== d.slug) throw new HttpError(400, 'drop_mismatch', 'Drop does not match session');
  const position = body.position_in_drop;
  if (!Number.isInteger(position) || position! < 0) throw new HttpError(400, 'position_required', 'Response position is required');

  const prior = await must(from('drops', 'answers').select('id, question_id, reward_currency, reward_value, reward_granted').eq('session_id', s.id).eq('position', position!).maybeSingle(), 'respuesta previa') as any;
  if (prior) {
    if (prior.question_id !== body.question_id) throw new HttpError(409, 'position_taken', 'Position already belongs to another question');
    if (s.position === position) await from('drops', 'sessions').update({ position: position! + 1 }).eq('id', s.id).eq('position', position!);
    return { response_id: prior.id, question_id: prior.question_id, reward_granted: prior.reward_granted, reward_type: prior.reward_currency === 'cash_usd' ? 'cash' : prior.reward_currency ? 'golden_ticket' : null, reward_value: Number(prior.reward_value), alreadyRecorded: true };
  }
  if (position !== s.position) throw new HttpError(409, 'out_of_order', 'Response position is out of order');
  const cards = orderForVersion(await cardsOf(d.id), d.config, s.drop_version);
  const card = cards[position!];
  if (!card || card.question_id !== body.question_id) throw new HttpError(400, 'wrong_question', 'Question is not part of this personalized drop position');
  const q = card.questions;

  const latency = typeof body.latency_ms === 'number' && Number.isFinite(body.latency_ms) && body.latency_ms >= 0 ? Math.round(body.latency_ms) : 0;
  // Una escena junta varios toques: la latencia mínima de lectura no aplica (el detalle va por ítem).
  const below = !(q.format === 'voice' || q.format === 'mayor_menor' || q.format === 'scene') && latency < (q.min_latency_ms ?? 400);
  const isTrap = q.format === 'trap' || q.format === 'trap_silent';
  // Una respuesta hablada no se puede dar "sin leer": la latencia mínima no aplica.
  const trapCorrect = isTrap ? Number(body.choice_index) === Number(q.content?.correctIndex) : null;
  const r = resolveReward(rewardOf(card), node.is_minor);
  let currency: 'cash_usd' | 'tickets' | null = r.cash > 0 ? 'cash_usd' : r.tickets > 0 ? 'tickets' : null;
  let value = r.cash > 0 ? r.cash : r.tickets;
  let granted = !below && trapCorrect !== false && currency !== null;
  if (q.format === 'scene') {
    // Escena: solo tickets (nunca plata), lo que paga la carta menos lo que puso. Un monto que no está en la carta no se acepta.
    try { value = sceneTickets(r.tickets, q.content ?? {}, body.scene); } catch { throw new HttpError(400, 'scene_cost_invalid', 'Monto de tickets inválido'); }
    currency = 'tickets';
    granted = true;
  }

  if (q.format === 'mayor_menor') {
    // La mano la tiene el servidor: lo que mande el teléfono no cuenta.
    const hand = await must(from('drops', 'hilo_hands').select('cards, decisions, status, multiplier').eq('session_id', s.id).eq('position', position!).maybeSingle(), 'mano') as any;
    if (hand && hand.status === 'playing') await from('drops', 'hilo_hands').update({ status: 'timeout', multiplier: 1, updated_at: new Date().toISOString() }).eq('session_id', s.id).eq('position', position!);
    body = { ...body, hilo: hand ? { status: hand.status === 'playing' ? 'timeout' : hand.status, multiplier: hand.status === 'playing' ? 1 : Number(hand.multiplier), steps: hand.status === 'busted' ? hand.decisions.length - 1 : hand.decisions.length, cards: hand.cards, decisions: hand.decisions } : null };
  }
  const obs = observationOf(q.format, q.format === 'market' ? marketContent(q.content ?? {}, cards) : (q.content ?? {}), body);
  const { data: ob, error: obErr } = await from('signal', 'observations').insert({
    pseudonym_id: node.pseudonym_id, app_slug: 'drops', instrument_type: 'drop', instrument_id: d.slug, instrument_version: String(s.drop_version),
    stimulus_id: q.id, stimulus: { format: q.format, label: q.label, text: q.content?.text ?? q.content?.prompt ?? null, card_type: q.card_type, signal_pair_id: q.signal_pair_id },
    kind: obs.kind, value: obs.value, value_text: obs.text, value_number: obs.number, latency_ms: latency || null,
    observed_at: new Date().toISOString(), session_id: s.id, position, study_id: d.study_id,
    context: { multiplier: Number(body.multiplier_at_position) || 1, test: a.test, below_threshold: below },
    quality: trapCorrect === false ? 'trap_failed' : below ? 'automatic' : 'valid',
    quality_note: trapCorrect === false ? 'Falló la trampa' : below ? 'Contestó más rápido de lo que se puede leer' : null,
    idempotency_key: `drops:${s.id}:${position}`,
  }).select('id').single();
  if (obErr && !obErr.message.includes('idempotency_key')) throw new Error(`observación: ${obErr.message}`);

  const { data: ans, error } = await from('drops', 'answers').insert({
    session_id: s.id, position, question_id: q.id, observation_id: (ob as any)?.id ?? null, latency_ms: latency || null,
    reward_currency: currency, reward_value: value, reward_granted: granted, trap_correct: trapCorrect, multiplier_at: Number(body.multiplier_at_position) || 1,
  }).select('id').single();
  if (error) {
    if (error.message.includes('duplicate')) return recordResponse(a, body); // otra pestaña la grabó recién
    throw new Error(`respuesta: ${error.message}`);
  }
  await from('drops', 'sessions').update({ position: position! + 1 }).eq('id', s.id).eq('position', position!);
  return { response_id: (ans as any).id, below_threshold: below, reward_granted: granted, reward_type: currency === 'cash_usd' ? 'cash' : currency ? 'golden_ticket' : null, reward_value: value };
}

export async function completeSession(a: Access, body: { session_id?: string; archetype_result?: unknown; bic_scores?: unknown }) {
  const { s, d } = await ownedSession(a, body.session_id);
  if (s.status === 'completed') return { ok: true, alreadyCompleted: true };
  if (s.status !== 'started') throw new HttpError(409, 'session_not_active', 'Session is not active');
  const cards = await cardsOf(d.id);
  const answers = await must(from('drops', 'answers').select('position, latency_ms, trap_correct, created_at').eq('session_id', s.id).order('position'), 'respuestas') as any[];
  if (answers.length < cards.length) throw new HttpError(409, 'unanswered', 'Session still has unanswered questions');
  const traps = answers.filter((x) => x.trap_correct !== null);
  const passed = traps.filter((x) => x.trap_correct).length;
  const lat = answers.map((x) => x.latency_ms).filter((x) => typeof x === 'number');
  const now = new Date();
  const detector = await runDetector(s.id, d, cards);
  const markets = await settleMarkets(s.id, cards);
  await must(from('drops', 'sessions').update({
    status: 'completed', completed_at: now.toISOString(), total_ms: Math.max(0, now.getTime() - Date.parse(s.started_at)),
    multiplier: sessionMultiplier(multiplierFor(d.config?.multiplierCheckpoints, answers.length),
      (await must(from('drops', 'hilo_hands').select('status, multiplier, position').eq('session_id', s.id), 'manos') as any[])
        .filter((h) => hiloMode(cards[h.position]?.questions.content) !== 'double')),
    traps_passed: passed, traps_failed: traps.length - passed,
    avg_latency_ms: lat.length ? Math.round(lat.reduce((p, c) => p + c, 0) / lat.length) : null,
    consistency: consistencyOf(answers), archetype: body.archetype_result ?? null, bic_scores: body.bic_scores ?? null,
    detector, markets: markets.length ? markets : null,
  }).eq('id', s.id).eq('status', 'started'), 'cerrar sesión');
  return { ok: true, trap_score: `${passed}/${traps.length}`, detector, markets };
}

// ---------- La máquina: acusa al cerrar la partida ----------

/** Lee las cartas de la máquina de esta partida y decide. Sin cartas de la máquina: null. */
async function runDetector(sessionId: string, d: DropRow, cards: DQ[]): Promise<DetectorVerdictOut | null> {
  const cfg = detectorConfig(d.config?.detector);
  const positions = cards.map((c, i) => (c.questions.format === 'voice' && c.questions.content?.detector === true ? i : -1)).filter((i) => i >= 0);
  if (!cfg || positions.length < 2) return null;
  const rows = await must(from('signal', 'observations').select('position, value').eq('session_id', sessionId).eq('kind', 'voice').in('position', positions), 'cartas de la máquina') as any[];
  const items: DetectorItem[] = [];
  const said = new Map<number, string>();
  for (const r of rows.sort((a, b) => a.position - b.position)) {
    const v = r.value ?? {};
    if (v.committed !== 'truth' && v.committed !== 'lie') continue;
    const position = positions.indexOf(r.position) + 1;
    said.set(position, String(v.transcript ?? '').trim());
    items.push({
      position, committed: v.committed,
      decision_ms: Number.isFinite(Number(v.decision_ms)) ? Number(v.decision_ms) : null,
      onset_ms: Number.isFinite(Number(v.first_word_ms)) ? Number(v.first_word_ms) : null,
      speech_ms: Number.isFinite(Number(v.speech_ms)) ? Number(v.speech_ms) : null,
      fillers: countFillers(String(v.transcript ?? '')),
    });
  }
  const r = detectorOutcome(items, cfg, sessionId);
  if (!r) return null;
  // Cada carta se nombra por lo que se preguntó ("la del famoso"), no por su número: nadie se acuerda cuál fue la segunda.
  const contentAt = (p: number) => cards[positions[p - 1]]?.questions.content ?? {};
  const label = (p: number) => detectorLabel(contentAt(p), p);
  return {
    ...r, text: detectorReason(r, label), lie_labels: r.lies.map(label),
    cards: items.map((it) => ({
      position: it.position, text: String(contentAt(it.position).text ?? ''), label: label(it.position),
      said: said.get(it.position) ?? '', lied: it.committed === 'lie', accused: r.accused.includes(it.position),
    })),
  };
}

/** Acredita lo ganado en el Drop. Idempotente: dos veces no paga dos veces. */
type ClaimSession = { id: string; status: string; position: number; multiplier: number; claimed_at: string | null; started_at: string; detector: any; markets: any };
const CLAIM_SESSION_COLS = 'id, status, position, multiplier, claimed_at, started_at, detector, markets';

/** Lo que ganó una partida terminada (tickets y plata), con todas las reglas del Drop. */
async function sessionTotal(d: { id: string }, s: ClaimSession) {
  const answers = await must(from('drops', 'answers').select('position, reward_currency, reward_value, reward_granted, trap_correct, questions(content)').eq('session_id', s.id), 'respuestas') as any[];
  // Doble o nada: cada mano jugada duplica o borra lo que se llevaba hasta ahí.
  const cards = await cardsOf(d.id);
  const hands = await must(from('drops', 'hilo_hands').select('status, multiplier, position').eq('session_id', s.id), 'manos') as any[];
  const doubles = hands
    .filter((h) => hiloMode(cards[h.position]?.questions.content) === 'double' && (h.status === 'busted' || (h.status === 'stood' && Number(h.multiplier) > 1)))
    .map((h) => ({ position: Number(h.position), won: h.status !== 'busted' }));
  const base = computeClaim(answers.map((x) => ({ ...x, reward_value: Number(x.reward_value), penalty: Number(x.questions?.content?.penalty) || 0 })), Number(s.multiplier) || 1, doubles);
  // Lo que dio la máquina y las predicciones se suman después del multiplicador: son premios fijos.
  const marketNet = (Array.isArray(s.markets) ? s.markets : []).reduce((t: number, m: any) => t + (Number(m.net) || 0), 0);
  return { usd: base.usd, tickets: Math.max(0, applyDetector(base.tickets, s.detector) + marketNet) };
}

async function activeSeasonId(d: { season_id?: string | null }) {
  return d.season_id ?? (await must(from('economy', 'seasons').select('id').eq('status', 'active').maybeSingle(), 'temporada') as any)?.id ?? null;
}

/** Acredita la partida en el ledger (idempotente por sesión) y la marca cobrada. */
async function creditSession(node: Node, d: { id: string; season_id?: string | null }, s: ClaimSession, total: { usd: number; tickets: number }) {
  const season = await activeSeasonId(d);
  const entries = [
    total.usd > 0 && node.adult_verified && { currency: 'cash_usd', amount: total.usd, key: `drop_cash:${s.id}` },
    total.tickets > 0 && { currency: 'tickets', amount: total.tickets, key: `drop_tickets:${s.id}` },
  ].filter(Boolean) as { currency: string; amount: number; key: string }[];
  for (const e of entries) {
    const { error } = await from('economy', 'ledger').insert({
      node_id: node.id, season_id: season, currency: e.currency, amount: e.amount, app_slug: 'drops', activity: 'drop_complete',
      source_type: 'drop_session', source_id: s.id, idempotency_key: e.key,
    });
    if (error && !error.message.includes('idempotency_key')) throw new HttpError(409, 'claim_failed', error.message);
  }
  await from('drops', 'sessions').update({ claimed_at: new Date().toISOString() }).eq('id', s.id).is('claimed_at', null);
}

export async function claimDrop(a: Access, body: { dropId?: string; drop_id?: string }) {
  const slug = body.dropId ?? body.drop_id;
  if (!slug) throw new HttpError(400, 'drop_required', 'Retiros de plata: todavía se piden por WhatsApp.');
  const node = await nodeOf(a.nodeId);
  const d = await must(from('drops', 'drops').select('id, slug, name, season_id, config').eq('slug', slug).maybeSingle(), 'drop') as any;
  if (!d) throw new HttpError(404, 'session_not_found', 'Session not found');
  const s = await must(from('drops', 'sessions').select(CLAIM_SESSION_COLS).eq('pseudonym_id', node.pseudonym_id).eq('drop_id', d.id).maybeSingle(), 'sesión') as ClaimSession | null;
  if (!s) throw new HttpError(404, 'session_not_found', 'Session not found');
  // Invitado web (vino de un anuncio): los tickets se reclaman por WhatsApp, recién ahí se acreditan.
  const phone = (await must(from('core', 'nodes').select('phone_e164').eq('id', node.id).single(), 'teléfono') as any).phone_e164 as string;
  if (!a.test && isGuestPhone(phone) && String(node.acquisition_channel ?? '').match(/^(ads:|web$)/)) {
    if (s.status !== 'completed') throw new HttpError(409, 'not_completed', 'Session is not completed');
    return webClaimOffer(node, d, s);
  }
  if (s.claimed_at && s.status === 'completed' && !a.test) {
    // Volvió a la pantalla final: el mismo botón de WhatsApp.
    const offer = await claimCode(node, d, s, true);
    return { ok: true, alreadyClaimed: true, botUrl: botUrl(), whatsapp: offer };
  }
  if (s.claimed_at) return { ok: true, alreadyClaimed: true, botUrl: botUrl() };
  if (s.status !== 'completed') throw new HttpError(409, 'not_completed', 'Session is not completed');
  const total = await sessionTotal(d, s);
  if (a.test) {
    // Prueba: muestra lo que hubiera cobrado, sin acreditar nada.
    await from('drops', 'sessions').update({ claimed_at: new Date().toISOString() }).eq('id', s.id).is('claimed_at', null);
    return { ok: true, alreadyClaimed: false, test: true, botUrl: botUrl(), credited: { usd: node.is_minor ? 0 : total.usd, coins: node.is_minor ? 0 : total.usd, tickets: total.tickets } };
  }
  await creditSession(node, d, s, total);
  const usd = node.adult_verified ? total.usd : 0;
  // Ganó plata pero no tiene la edad verificada: queda pendiente hasta que la confirme.
  const cashPending = !node.adult_verified && !node.is_minor ? total.usd : 0;
  // Sin aviso automático: el botón de la pantalla final abre WhatsApp con el código, y el bot contesta
  // con los tickets, el sorteo y el link para invitar (igual que para los que vienen de un anuncio).
  const offer = await claimCode(node, d, s, true, total.tickets);
  return { ok: true, alreadyClaimed: false, credited: { usd, coins: usd, tickets: total.tickets }, cashPending, botUrl: botUrl(), whatsapp: offer };
}

// ---------- Entrada web desde anuncios ----------
/** Alguien llega desde un anuncio (o el link de un amigo): nodo invitado sin teléfono y link al onboarding. */
export async function webStart(b: { ref?: unknown; source?: unknown; client?: unknown; drop?: unknown; direct?: unknown; device?: unknown }, userAgent?: string | null) {
  // La vista previa de un link (Facebook, WhatsApp…) no es una persona: no crea nodo ni entra al embudo.
  if (isCrawler(userAgent)) return { ok: true, crawler: true };
  const ref = cleanReferral(b.ref);
  // /jugar?drop=<slug>: el anuncio elige el Drop. Sin eso, el último publicado. Si el que pide ya cerró, el link de un
  // amigo sigue con el que está en juego; un anuncio no, porque prometió otra cosa.
  const live = await liveDrops();
  const wanted = cleanDropSlug(b.drop);
  const d = (wanted ? live.find((x) => x.slug === wanted) : null) ?? (wanted && !ref ? null : live[0]) ?? null;
  if (!d) throw new HttpError(410, 'no_drop', wanted && live.length ? 'Este Drop ya cerró.' : 'Ahora no hay ningún Drop en juego. Volvé en unos días.');
  const referrer = ref ? await must(from('core', 'nodes').select('id').eq('referral_code', ref).maybeSingle(), 'invitó') as { id: string } | null : null;
  const source = cleanSource(b.source) ?? (referrer ? 'amigo' : null);
  let nodeId: string | null = null;
  for (let i = 0; i < 3 && !nodeId; i++) {
    const { data, error } = await from('core', 'nodes').insert({
      phone_e164: guestPhone(), status: 'pending', acquisition_channel: webChannel(source), referred_by: referrer?.id ?? null, last_active_at: new Date().toISOString(),
    }).select('id').single();
    if (!error) nodeId = (data as any).id;
    else if (!/duplicate/i.test(error.message)) throw new Error(`nodo web: ${error.message}`);
  }
  if (!nodeId) throw new Error('nodo web: no se pudo crear');
  const started = { drop_slug: d.slug, event: 'web_start', node_id: nodeId, client_id: clientId(b.client), source, user_agent: userAgent?.slice(0, 300) ?? null };
  if (b.direct === true && directEntry(d.config)) {
    const [play] = await Promise.all([directStart(nodeId, d, b.device), from('drops', 'join_events').insert(started)]);
    return play;
  }
  const link = await createDropsLink(nodeId, { purpose: 'onboarding', dropSlug: d.slug, hours: 72 });
  // Todo en una sola vuelta: el token (sin pasar por /a/<código>) y la placa, para mostrarla apenas carga la página.
  const [access] = await Promise.all([
    exchangeCode(link.code),
    from('drops', 'join_events').insert(started),
  ]);
  const cfg = (d.config ?? {}) as Record<string, any>;
  const intro = cfg.splash && cfg.splash.mode !== 'none' ? { slug: d.slug, splash: cfg.splash, prize: cfg.reveal?.prize ?? null } : null;
  return { ok: true, url: link.url, code: link.code, token: access.token, intro };
}

/**
 * Drop sin placa de inicio y con el perfil intercalado: no hay nada que mostrar antes de la primera carta, así que el
 * acceso, las cartas y la partida van en la misma respuesta (de a uno eran siete idas y vueltas con la pantalla vacía).
 */
async function directStart(nodeId: string, d: DropRow, device: unknown) {
  const [link, cards, session] = await Promise.all([
    createDropsLink(nodeId, { purpose: 'drop', dropSlug: d.slug, hours: 72, opened: true }),
    cardsOf(d.id),
    (async () => {
      const node = await nodeOf(nodeId);
      const { data, error } = await insertSession(node.pseudonym_id, d, device);
      if (error) throw new Error(`sesión: ${error.message}`);
      return { node, id: (data as any).id as string };
    })(),
  ]);
  if (!cards.length) throw new HttpError(404, 'no_questions', 'Active drop has no questions for this user');
  return {
    ok: true, url: link.url, code: link.code, token: await signToken(env.sessionSecret, link.id, link.hours), intro: null,
    play: { drop: playableDrop(d, cards, session.node), sessionId: session.id },
  };
}

/** Final de un invitado web: el código para reclamar por WhatsApp (uno por partida) y cuánto va a sumar. */
async function webClaimOffer(node: Node, d: { id: string; name: string }, s: ClaimSession) {
  const total = await sessionTotal(d, s);
  const whatsapp = await claimCode(node, d, s, false, total.tickets);
  return { ok: true, alreadyClaimed: whatsapp.claimed, pendingWhatsapp: true, credited: { usd: 0, coins: 0, tickets: total.tickets }, cashPending: 0, whatsapp };
}

/**
 * El código que lleva el mensaje armado del botón de la pantalla final (uno por partida).
 * credited: la partida ya está a nombre de este nodo (vino por WhatsApp); el mensaje solo pide la respuesta del bot.
 */
async function claimCode(node: Node, d: { id: string }, s: ClaimSession, credited: boolean, tickets?: number) {
  let row = await must(from('drops', 'web_claims').select('code, claimed_at, tickets').eq('session_id', s.id).maybeSingle(), 'reclamo') as { code: string; claimed_at: string | null; tickets: number } | null;
  for (let i = 0; i < 5 && !row; i++) {
    const code = newClaimCode();
    const now = new Date().toISOString();
    const { error } = await from('drops', 'web_claims').insert({ code, node_id: node.id, drop_id: d.id, session_id: s.id, tickets: tickets ?? 0, ...(credited ? { claimed_at: now, claimed_node_id: node.id } : {}) });
    if (!error) row = { code, claimed_at: credited ? now : null, tickets: tickets ?? 0 };
    else if (!/duplicate/i.test(error.message)) throw new Error(`reclamo: ${error.message}`);
    else row = await must(from('drops', 'web_claims').select('code, claimed_at, tickets').eq('session_id', s.id).maybeSingle(), 'reclamo') as any;
  }
  if (!row) throw new Error('reclamo: no se pudo crear el código');
  if (!row.claimed_at && tickets != null) await from('drops', 'web_claims').update({ tickets }).eq('code', row.code);
  const t = tickets ?? Number(row.tickets) ?? 0;
  return { code: row.code, url: env.watiChannel ? whatsappUrl(env.watiChannel, claimPrefill(row.code)) : null, tickets: t, referralTickets: REFERRAL_TICKETS, claimed: Boolean(row.claimed_at) };
}

async function ensureReferralCode(nodeId: string) {
  const n = await must(from('core', 'nodes').select('referral_code').eq('id', nodeId).single(), 'código') as { referral_code: string | null };
  if (n.referral_code) return n.referral_code;
  for (let i = 0; i < 5; i++) {
    const code = newReferralCode();
    const { data, error } = await from('core', 'nodes').update({ referral_code: code }).eq('id', nodeId).is('referral_code', null).select('referral_code');
    if (!error && data?.length) return code;
    if (!error) return (await must(from('core', 'nodes').select('referral_code').eq('id', nodeId).single(), 'código') as any).referral_code as string;
  }
  throw new Error('no se pudo crear el código de invitación');
}

/** Chat con el bot (el botón de la pantalla final para quien ya tiene WhatsApp). */
const botUrl = () => (env.watiChannel ? whatsappUrl(env.watiChannel, 'RANKING') : null);

/** El link para invitar lleva al mismo Drop que jugó. */
const inviteUrl = (code: string, slug: string) => `${env.dropsOrigin}/jugar?drop=${slug}&r=${code}`;

/**
 * Llegó un código por WhatsApp. El invitado web toma ese número (o se une al nodo que ya lo tenía),
 * se le acredita la partida y, si es su primera vez, el amigo que lo invitó suma REFERRAL_TICKETS.
 * null: el código no existe (el mensaje sigue el camino normal).
 */
/**
 * El personaje que manda el bot como imagen al reclamar (Drop 04). El Drop lo pide en config.profileImage.label:
 * la carta cuya respuesta trae el personaje. Sin eso, o si la partida no llegó hasta ahí, null.
 */
export async function sessionProfile(sessionId: string, config: any): Promise<Drop04Profile | null> {
  const label = typeof config?.profileImage?.label === 'string' ? config.profileImage.label : null;
  if (!label) return null;
  const ob = await must(from('signal', 'observations').select('value').eq('session_id', sessionId).eq('stimulus->>label', label)
    .order('observed_at', { ascending: false }).limit(1).maybeSingle(), 'personaje') as { value: unknown } | null;
  return ob ? drop04Profile(ob.value) : null;
}

export async function claimWebTickets(phone: string, code: string): Promise<{ nodeId: string; reply: WebClaimReply; profile?: Drop04Profile | null } | null> {
  const claim = await must(from('drops', 'web_claims').select('code, node_id, drop_id, session_id, claimed_at, claimed_node_id').eq('code', code).maybeSingle(), 'reclamo') as any;
  if (!claim) return null;
  const byPhone = await must(from('core', 'nodes').select('id, status').eq('phone_e164', phone).maybeSingle(), 'nodo') as { id: string; status: string } | null;
  if (byPhone && ['blocked', 'archived'].includes(byPhone.status)) return null;
  const d = await must(from('drops', 'drops').select('id, slug, name, season_id, config').eq('id', claim.drop_id).single(), 'drop') as any;
  // Lo que le cuenta el bot: tickets que tiene en la temporada, el sorteo y su link para invitar.
  const holder = async (nodeId: string) => {
    const ref = await ensureReferralCode(nodeId);
    const season = await activeSeasonId(d);
    const me = season ? await must(from('economy', 'season_ranking').select('tickets').eq('season_id', season).eq('node_id', nodeId).maybeSingle(), 'tickets') as any : null;
    const nick = (await must(from('core', 'nodes').select('nickname').eq('id', nodeId).single(), 'apodo') as any).nickname as string | null;
    return { nickname: nick, tickets: Math.max(0, Math.round(Number(me?.tickets) || 0)), prize: prizeInfo(d.config), inviteUrl: inviteUrl(ref, d.slug), referralTickets: REFERRAL_TICKETS };
  };
  if (claim.claimed_at) {
    if (byPhone && byPhone.id === claim.claimed_node_id) return { nodeId: byPhone.id, reply: { status: 'already_yours', ...(await holder(byPhone.id)) }, profile: await sessionProfile(claim.session_id, d.config).catch(() => null) };
    return byPhone ? { nodeId: byPhone.id, reply: { status: 'used_by_other' } } : null;
  }
  const guest = await must(from('core', 'nodes').select('id, phone_e164, nickname, birth_date, gender, province, city, referred_by').eq('id', claim.node_id).single(), 'invitado') as any;
  const now = new Date().toISOString();
  let targetId: string;
  let firstTime: boolean;
  if (!byPhone) {
    // Número nuevo: el invitado pasa a ser este número.
    await must(from('core', 'nodes').update({ phone_e164: phone, status: 'active', phone_verified_at: now, last_active_at: now }).eq('id', guest.id), 'activar nodo');
    targetId = guest.id;
    firstTime = true;
  } else {
    // El número ya estaba: su partida web pasa a ese nodo, salvo que ya haya jugado este Drop.
    targetId = byPhone.id;
    const target = await nodeOf(targetId);
    const theirs = await must(from('drops', 'sessions').select('id, status').eq('pseudonym_id', target.pseudonym_id).eq('drop_id', d.id).maybeSingle(), 'sesión previa') as { id: string; status: string } | null;
    if (theirs?.status === 'completed') {
      await from('drops', 'web_claims').update({ claimed_at: now, claimed_node_id: targetId, tickets: 0 }).eq('code', code);
      return { nodeId: targetId, reply: { status: 'already_played' } };
    }
    // Si con el link del bot había abierto este mismo Drop sin terminarlo, vale la partida que terminó: la otra se retira y
    // sus respuestas quedan excluidas. Si no, contaría dos veces y podría jugarlo y cobrarlo de nuevo.
    if (theirs) {
      await must(from('signal', 'observations').update({ quality: 'excluded', quality_note: 'Partida sin terminar: después terminó este Drop por la web.' }).eq('session_id', theirs.id), 'apartar respuestas');
      await must(from('drops', 'sessions').delete().eq('id', theirs.id).neq('status', 'completed'), 'retirar partida sin terminar');
    }
    // Las respuestas no se reescriben (la base no deja cambiarles el seudónimo): el panel las lee del dueño de la partida.
    await must(from('drops', 'sessions').update({ pseudonym_id: target.pseudonym_id }).eq('id', claim.session_id), 'mover partida');
    const fill: Record<string, unknown> = {};
    for (const k of ['nickname', 'birth_date', 'gender', 'province', 'city']) if (guest[k] && !(target as any)[k]) fill[k] = guest[k];
    const prev = await must(from('core', 'nodes').select('referred_by').eq('id', targetId).single(), 'invitó') as any;
    if (!prev.referred_by && guest.referred_by && guest.referred_by !== targetId) fill.referred_by = guest.referred_by;
    await from('core', 'nodes').update({ ...fill, ...(byPhone.status === 'pending' ? { status: 'active' } : {}), last_active_at: now }).eq('id', targetId);
    await from('core', 'nodes').update({ status: 'archived' }).eq('id', guest.id);
    const { count } = await from('economy', 'ledger').select('id', { count: 'exact', head: true }).eq('node_id', targetId);
    firstTime = (count ?? 0) === 0;
  }
  const node = await nodeOf(targetId);
  const s = await must(from('drops', 'sessions').select(CLAIM_SESSION_COLS).eq('id', claim.session_id).single(), 'sesión') as ClaimSession;
  const total = await sessionTotal(d, s);
  await creditSession(node, d, s, total);
  await from('drops', 'web_claims').update({ claimed_at: now, claimed_node_id: targetId, tickets: total.tickets }).eq('code', code);
  await from('drops', 'join_events').insert({ drop_slug: d.slug, event: 'web_claimed', node_id: targetId });

  // Premio al que invitó: una vez por amigo nuevo.
  const referrer = (await must(from('core', 'nodes').select('referred_by').eq('id', targetId).single(), 'invitó') as any).referred_by as string | null;
  if (firstTime && referrer && referrer !== targetId) {
    const { error } = await from('economy', 'ledger').insert({
      node_id: referrer, season_id: await activeSeasonId(d), currency: 'tickets', amount: REFERRAL_TICKETS, app_slug: 'drops', activity: 'referral',
      source_type: 'node', source_id: targetId, idempotency_key: `referral:${targetId}`,
    });
    if (!error) {
      try {
        const season = await activeSeasonId(d);
        const r = season ? await must(from('economy', 'season_ranking').select('tickets').eq('season_id', season).eq('node_id', referrer).maybeSingle(), 'tickets') as any : null;
        await notifyReferrer(referrer, { friend: node.nickname, tickets: REFERRAL_TICKETS, total: r ? Math.round(Number(r.tickets) || 0) : null, perChance: prizeInfo(d.config)?.ticketsPerChance });
      } catch (e) { console.error('aviso al que invitó', e); }
    } else if (!error.message.includes('idempotency_key')) console.error('premio por invitar', error.message);
  }

  const h = await holder(targetId);
  // Si la vista del ranking todavía no lo cuenta, al menos lo que acaba de ganar.
  return { nodeId: targetId, reply: { status: 'credited', ...h, tickets: Math.max(h.tickets, total.tickets) }, profile: await sessionProfile(claim.session_id, d.config).catch(() => null) };
}

// ---------- Perfil, billetera, ranking ----------
export async function userProfile(a: Access) {
  const node = await nodeOf(a.nodeId);
  const n = await must(from('core', 'nodes').select('created_at, last_active_at').eq('id', node.id).single(), 'nodo') as any;
  const bal = await must(from('economy', 'balances').select('cash_usd, tickets, tickets_lifetime').eq('node_id', node.id).maybeSingle(), 'saldo') as any;
  const season = await must(from('economy', 'seasons').select('id').eq('status', 'active').maybeSingle(), 'temporada') as any;
  const st = season ? await must(from('economy', 'season_tickets').select('tickets').eq('season_id', season.id).eq('node_id', node.id).maybeSingle(), 'tickets temporada') as any : null;
  const wallet = await must(from('economy', 'wallets').select('alias').eq('node_id', node.id).maybeSingle(), 'billetera') as any;
  const { count } = await from('drops', 'sessions').select('id', { count: 'exact', head: true }).eq('pseudonym_id', node.pseudonym_id).eq('status', 'completed');
  const tx = await must(from('economy', 'ledger').select('id, currency, amount, app_slug, activity, source_id, created_at').eq('node_id', node.id).order('created_at', { ascending: false }).limit(20), 'movimientos') as any[];
  return {
    profile: {
      nodeId: node.id, username: node.nickname, firstName: node.nickname, lastName: '', walletAlias: wallet?.alias ?? null,
      totalCoins: Number(bal?.cash_usd ?? 0), seasonTickets: Number(st?.tickets ?? 0), lifetimeTickets: Number(bal?.tickets_lifetime ?? 0),
      dropsCompleted: count ?? 0, botQuestionsAnswered: 0, firstSeen: n.created_at, lastActiveAt: n.last_active_at ?? n.created_at,
    },
    transactions: tx.map((t) => ({
      txId: String(t.id), nodeId: node.id, rewardType: t.currency === 'cash_usd' ? 'coins' : 'tickets', rewardValue: Number(t.amount),
      source: t.app_slug === 'drops' ? 'drop' : t.app_slug ?? t.activity, sourceId: t.source_id, createdAt: t.created_at,
    })),
  };
}

export async function setWallet(a: Access, body: { walletAlias?: string; wallet_alias?: string }) {
  const node = await nodeOf(a.nodeId);
  if (node.is_minor) throw new HttpError(403, 'minor', 'Los menores de 18 no usan billetera de cobro');
  const alias = normalizeWallet(body.walletAlias ?? body.wallet_alias);
  if (!alias) throw new HttpError(400, 'bad_wallet', 'Alias de billetera inválido');
  await must(from('economy', 'wallets').upsert({ node_id: node.id, alias, updated_at: new Date().toISOString() }), 'billetera');
  return { ok: true };
}

export async function economyPolicy(a: Access) {
  const node = await nodeOf(a.nodeId);
  return { ...POLICY, isMinor: node.is_minor };
}

export async function leaderboard(limit = 20) {
  const season = await must(from('economy', 'seasons').select('id, slug, name, starts_at, ends_at, status, prizes, created_at').eq('status', 'active').maybeSingle(), 'temporada') as any;
  if (!season) return { season: null, leaderboard: [], totalUsers: 0 };
  const rows = await must(from('economy', 'season_ranking').select('node_id, alias, tickets, position, players').eq('season_id', season.id).order('position').limit(Math.min(100, Math.max(1, limit))), 'ranking') as any[];
  const names = rows.length ? await must(from('core', 'nodes').select('id, nickname').in('id', rows.map((r) => r.node_id)), 'apodos') as any[] : [];
  const nick = new Map(names.map((x) => [x.id, x.nickname]));
  const prizes = Array.isArray(season.prizes) ? season.prizes : Object.entries(season.prizes ?? {}).map(([position, v]: [string, any]) => ({ position: Number(position), ...(typeof v === 'object' ? v : { description: String(v) }) }));
  return {
    season: { seasonId: season.id, name: season.name, startDate: season.starts_at ?? season.created_at, endDate: season.ends_at ?? null, prizes, prizeImageUrl: null, active: true, createdAt: season.created_at },
    leaderboard: rows.map((r) => ({
      position: Number(r.position), nodeId: r.node_id, username: nick.get(r.node_id) || r.alias, firstName: nick.get(r.node_id) || r.alias,
      seasonTickets: Number(r.tickets), lifetimeTickets: Number(r.tickets), dropsCompleted: 0, botQuestionsAnswered: 0,
    })),
    totalUsers: Number(rows[0]?.players ?? 0),
  };
}

// ---------- Onboarding ----------
async function nextAfterOnboarding(node: Node, a: Access) {
  const d = a.dropSlug ? await dropFor(a) : await dropForNode(node.id);
  if (!d || !ageGate(d.config, node.age)) return { nextAction: 'waitlist', dropUrl: null, dropId: null, dropName: null };
  const s = await sessionOf(node.pseudonym_id, d.id);
  if (s?.claimed_at) return { nextAction: 'waitlist', dropUrl: null, dropId: null, dropName: null };
  const link = await createDropsLink(node.id, { purpose: 'drop', dropSlug: d.slug, hours: 48 });
  return { nextAction: 'drop', dropUrl: link.url, dropId: d.slug, dropName: d.name };
}

/** Textos del onboarding editados en el panel (core.apps.config.onboarding de 'drops'). Sin editar: null y el reproductor usa los suyos. */
async function onboardingTexts() {
  const { data, error } = await from('core', 'apps').select('config').eq('slug', 'drops').maybeSingle();
  if (error) return null;
  return (data as any)?.config?.onboarding ?? null;
}

/**
 * El personaje de la partida terminada de este nodo en el Drop en juego, si el Drop lo manda como imagen
 * (Drop 04). Para los que ya tenían WhatsApp: no mandan código, el botón final les abre el chat con el bot.
 */
export async function liveProfileFor(nodeId: string): Promise<{ profile: Drop04Profile; nickname: string | null } | null> {
  const withImage = (await liveDrops()).filter((d) => (d.config as any)?.profileImage?.label);
  if (!withImage.length) return null;
  const node = await nodeOf(nodeId);
  for (const d of withImage) {
    const s = await must(from('drops', 'sessions').select('id').eq('pseudonym_id', node.pseudonym_id).eq('drop_id', d.id).eq('status', 'completed').maybeSingle(), 'partida') as { id: string } | null;
    const profile = s ? await sessionProfile(s.id, d.config) : null;
    if (profile) return { profile, nickname: node.nickname };
  }
  return null;
}

/** La placa de entrada del Drop que va a jugar: se muestra antes del onboarding. */
async function introFor(a: Access) {
  const d = await dropFor({ ...a, purpose: 'drop', destination: 'drop' });
  const cfg = (d?.config ?? {}) as Record<string, any>;
  if (!d || !cfg.splash) return null;
  return { slug: d.slug, splash: cfg.splash, prize: cfg.reveal?.prize ?? null };
}

// ---------- Embudo ----------
const FUNNEL_STEPS = new Set(['intro_view', 'intro_enter', 'onb_step', 'onb_done', 'onb_single', 'link', 'js_error', 'card_view', 'card_touch', 'card_lift', 'card_stay', 'page_touch', 'card_leave', 'load_leave']);
/** Un paso del embudo que solo ve el teléfono (la placa, cada pregunta del onboarding, la primera carta). Una vez por persona y paso. */
export async function funnelStep(a: Access, b: { step?: unknown; detail?: unknown; drop?: unknown }) {
  const step = String(b.step ?? '');
  if (!FUNNEL_STEPS.has(step)) throw new HttpError(400, 'bad_step', 'Paso desconocido');
  const detail = String(b.detail ?? '').replace(/[^a-z0-9_-]/gi, '').slice(0, 60);
  const drop = b.drop ? String(b.drop).replace(/[^a-z0-9-]/g, '').slice(0, 80) : null;
  await from('drops', 'funnel_events').upsert({ node_id: a.nodeId, step, detail, drop_slug: drop }, { onConflict: 'node_id,step,detail', ignoreDuplicates: true });
  return { ok: true };
}

/** El Drop en juego pide el onboarding de una sola pantalla (config.onboarding.mode = 'single'). */
/** Lo que el onboarding necesita saber del Drop en juego: si pide la pantalla única y qué experiencia precargar. */
async function liveDropHints(a: Access) {
  const d = await dropFor({ ...a, purpose: 'drop', destination: 'drop' }).catch(() => null);
  const cfg = (d?.config as any) ?? {};
  const src = typeof cfg.experience?.src === 'string' && cfg.experience.src.startsWith('/') ? cfg.experience.src : null;
  return { single: cfg.onboarding?.mode === 'single', inline: inlineOnboarding(cfg), experience: src };
}

export async function applyInit(a: Access) {
  // En paralelo: el perfil, los textos del onboarding y el Drop en juego (antes iban de a uno).
  const [node, onboarding, hints] = await Promise.all([nodeOf(a.nodeId), onboardingTexts(), liveDropHints(a)]);
  const base = { ok: true, nodeId: node.id, status: node.status, onboardingStep: onboarded(node) ? 100 : 0, referralCode: null, onboarding, single: hints.single, experience: hints.experience };
  // Con el onboarding intercalado se entra directo al Drop: edad, género y zona se preguntan adentro.
  if ((onboarded(node) || hints.inline) && playable(node, a.test)) return { ...base, inline: hints.inline, intro: hints.inline ? await introFor(a).catch(() => null) : undefined, ...(await nextAfterOnboarding(node, a)) };
  return { ...base, nextAction: 'onboarding', dropUrl: null, dropId: null, dropName: null, intro: await introFor(a).catch(() => null) };
}

export async function apply(a: Access, b: Record<string, any>) {
  const node = await nodeOf(a.nodeId);
  const nickname = String(b.nickname ?? '').trim().slice(0, 40);
  const age = Number.parseInt(String(b.age ?? ''), 10);
  const gender = String(b.gender ?? '').trim().slice(0, 40) || null;
  const loc = b.location_province ? { province: String(b.location_province).slice(0, 80), city: b.location_city ? String(b.location_city).slice(0, 80) : null } : parseLocation(b.location);
  const platforms = Array.isArray(b.platforms) ? [...new Set(b.platforms.map((p: unknown) => String(p).slice(0, 40)))].slice(0, 12) : [];
  // El onboarding de una pantalla (single) no pide apodo.
  if ((!nickname && b.single !== true) || !(age >= 15 && age <= 35) || !gender || !loc.province) {
    throw new HttpError(400, 'incomplete_profile', 'Incomplete or invalid onboarding profile');
  }
  const now = new Date().toISOString();
  await must(from('core', 'nodes').update({
    ...(nickname ? { nickname } : {}), birth_date: birthDateFromAge(age), gender, province: loc.province, city: loc.city,
    ...(['pending', 'waitlisted'].includes(node.status) ? { status: 'active' } : {}), last_active_at: now,
  }).eq('id', node.id), 'guardar perfil');
  // Las redes ya no se preguntan; si un onboarding viejo las manda, quedan como señal del nodo.
  if (platforms.length) await from('signal', 'observations').insert({
    pseudonym_id: node.pseudonym_id, app_slug: 'drops', instrument_type: 'onboarding', instrument_id: 'onboarding', instrument_version: '1',
    stimulus_id: 'platforms', stimulus: { prompt: '¿Qué redes usás?' }, kind: 'declared', value: { platforms }, value_text: platforms.join(', '),
    observed_at: now, idempotency_key: `onboarding:platforms:${node.id}:${now.slice(0, 10)}`,
  });
  const fresh = await nodeOf(node.id);
  await from('drops', 'funnel_events').upsert({ node_id: node.id, step: 'onb_done', detail: '' }, { onConflict: 'node_id,step,detail', ignoreDuplicates: true });
  const next = await nextAfterOnboarding(fresh, a);
  return { ok: true, applicationId: node.id, referralCode: null, queuePosition: 0, whatsappNoticeStatus: null, ...next, dropAccessExpiresAt: null };
}

// ---------- Mayor o menor dentro del Drop ----------
async function cardAt(a: Access, sessionId: string | undefined, position: number | undefined, questionId: string | undefined, format: string) {
  const { node, s, d } = await ownedSession(a, sessionId);
  if (!playable(node, a.test)) throw new HttpError(403, 'not_authorized', 'Not authorized');
  if (s.status !== 'started') throw new HttpError(409, 'session_not_active', 'Session is not active');
  if (!Number.isInteger(position) || position! < 0) throw new HttpError(400, 'position_required', 'position required');
  const card = orderForVersion(await cardsOf(d.id), d.config, s.drop_version)[position!];
  if (!card || card.question_id !== questionId || card.questions.format !== format) throw new HttpError(400, 'wrong_question', 'Question is not part of this drop position');
  return { node, s, d, q: card.questions };
}

export async function dropHilo(a: Access, b: { session_id?: string; position?: number; question_id?: string; action?: string; at_step?: number }) {
  const action = (['start', 'higher', 'lower', 'stand'].includes(String(b.action)) ? b.action : 'start') as HiloAction;
  const { s, q } = await cardAt(a, b.session_id, b.position, b.question_id, 'mayor_menor');
  const ladder = hiloLadder(q.content);
  const row = await must(from('drops', 'hilo_hands').select('cards, decisions, status, multiplier').eq('session_id', s.id).eq('position', b.position!).maybeSingle(), 'mano') as any;
  const current: Hand | null = row ? { cards: row.cards, decisions: row.decisions, status: row.status, multiplier: Number(row.multiplier) } : null;
  // Mano a favor: la carta que sale siempre le da la razón al jugador.
  const rigged = q.content?.alwaysWin === true && current && (action === 'higher' || action === 'lower')
    ? winningDraw(current.cards[current.cards.length - 1], action) : undefined;
  const next = hiloStep(current, action, ladder, rigged, typeof b.at_step === 'number' ? b.at_step : undefined, firstCardDraw(q.content));
  if (!row) {
    const { error } = await from('drops', 'hilo_hands').insert({ session_id: s.id, position: b.position, question_id: q.id, cards: next.cards, decisions: next.decisions, status: next.status, multiplier: next.multiplier });
    if (error) return dropHilo(a, { ...b, action: 'start' }); // otra pestaña la arrancó recién
  } else if (next.cards.length !== row.cards.length || next.status !== row.status) {
    // Solo avanza si nadie la movió en el medio (mismo largo de decisiones).
    const { data } = await from('drops', 'hilo_hands').update({ cards: next.cards, decisions: next.decisions, status: next.status, multiplier: next.multiplier, updated_at: new Date().toISOString() })
      .eq('session_id', s.id).eq('position', b.position!).eq('status', 'playing').select('session_id');
    if (!data?.length) return dropHilo(a, { ...b, action: 'start' });
  }
  return hiloView(next, ladder);
}

// ---------- Pregunta por voz dentro del Drop ----------
const DROPS_AUDIO = 'drops-audio';
let dropsAudioReady = false;

/** Recibe el audio, lo transcribe, lo guarda en privado y lo registra como la respuesta de esa carta. */
export async function recordVoice(a: Access, form: FormData) {
  const sessionId = String(form.get('session_id') ?? ''), questionId = String(form.get('question_id') ?? '');
  const position = Number.parseInt(String(form.get('position_in_drop') ?? ''), 10);
  const { s, q } = await cardAt(a, sessionId, position, questionId, 'voice');
  const audio = form.get('audio');
  const latency = Number(form.get('latency_ms')) || null;
  let voice: VoiceAnswer | null = null;
  if (audio instanceof Blob && audio.size > 800) {
    if (audio.size > 6_000_000) throw new HttpError(413, 'too_big', 'Audio demasiado largo');
    const ext = audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : audio.type.includes('mpeg') ? 'mp3' : audio.type.includes('wav') ? 'wav' : 'webm';
    let path: string | null = null;
    try {
      const st = db().storage;
      if (!dropsAudioReady) { const { data } = await st.getBucket(DROPS_AUDIO); if (!data) await st.createBucket(DROPS_AUDIO, { public: false, fileSizeLimit: 8_000_000 }); dropsAudioReady = true; }
      path = `${s.id}/${position}.${ext}`;
      const { error } = await st.from(DROPS_AUDIO).upload(path, audio, { contentType: audio.type || 'audio/webm', upsert: true });
      if (error) path = null;
    } catch { path = null; }
    let transcript = '', words: Awaited<ReturnType<typeof stt>>['words'] = [];
    try { ({ text: transcript, words } = await stt(audio, `drop-${position}.${ext}`)); } catch (e) { console.error('stt drops', e); }
    const type = (['choice', 'yes_no', 'agree', 'number', 'open'].includes(q.content?.answerType) ? q.content.answerType : 'open') as any;
    const parsed = parseAnswer(type, transcript, type === 'choice' ? { a: String(q.content?.optionA ?? ''), b: String(q.content?.optionB ?? '') } : undefined);
    const wf = wordFeatures(words);
    voice = {
      transcript, stated: parsed.kind, number: 'value' in parsed ? (parsed as any).value : null, audio_path: path ? `${DROPS_AUDIO}/${path}` : null,
      speech_ms: Number(form.get('speech_ms')) || null, words: wf.words, first_word_ms: wf.first_word_ms, mode: 'audio',
    };
  } else {
    // Contestó escribiendo: se guarda igual que una transcripción, marcada como texto.
    const typed = cleanTypedAnswer(form.get('text'));
    if (typed) {
      const type = (['choice', 'yes_no', 'agree', 'number', 'open'].includes(q.content?.answerType) ? q.content.answerType : 'open') as any;
      const parsed = parseAnswer(type, typed, type === 'choice' ? { a: String(q.content?.optionA ?? ''), b: String(q.content?.optionB ?? '') } : undefined);
      voice = {
        transcript: typed, stated: parsed.kind, number: 'value' in parsed ? (parsed as any).value : null, audio_path: null,
        speech_ms: null, words: typed.split(' ').length, first_word_ms: null, mode: 'text',
      };
    }
  }
  // Carta de la máquina: la marca secreta (verdad o mentira) y cuánto tardó en decidirla.
  if (q.content?.detector === true) {
    const committed = String(form.get('committed') ?? '');
    if (committed !== 'truth' && committed !== 'lie') throw new HttpError(400, 'committed_required', 'Falta marcar verdad o mentira');
    const decision = Number(form.get('decision_ms'));
    voice = { ...(voice ?? { transcript: '', stated: null, number: null, audio_path: null, speech_ms: null, words: 0, first_word_ms: null }), committed, decision_ms: Number.isFinite(decision) && decision >= 0 ? Math.round(decision) : null };
  }
  const r = await recordResponse(a, { session_id: sessionId, question_id: questionId, position_in_drop: position, latency_ms: latency, voice, multiplier_at_position: Number(form.get('multiplier_at_position')) || 1, meta: form.get('meta') });
  return { ...r, transcript: voice?.transcript ?? null };
}

/** La voz de BRUTAL leyendo una carta de voz del Drop que se está jugando (solo esos textos). */
export async function dropTts(a: Access, b: { text?: string }) {
  const text = String(b.text ?? '');
  if (!text || text.length > 400) throw new HttpError(400, 'bad_text', 'bad text');
  const d = await dropFor(a);
  if (!d) throw new HttpError(404, 'no_active_drop', 'No active drop');
  const voiced = voiceScript((await cardsOf(d.id)).map((c) => ({ format: c.questions.format, content: c.questions.content })));
  if (!voiced.includes(text)) throw new HttpError(403, 'not_in_script', 'not in script');
  const exp = await must(from('pressure', 'experiments').select('definition').order('created_at', { ascending: false }).limit(1).maybeSingle(), 'voz') as any;
  const voice = d.config?.voice ?? exp?.definition?.voice;
  if (!voice?.voice_id) throw new HttpError(503, 'voice_not_configured', 'Sin voz configurada');
  return tts(text, voice);
}

// ---------- Perfil dentro del Drop ----------
/** Un dato del perfil contestado entre escenas (edad, género o zona). Con los tres completos, el onboarding queda hecho. */
export async function saveProfileField(a: Access, b: { field?: unknown; value?: unknown }) {
  const node = await nodeOf(a.nodeId);
  const d = await dropFor(a);
  const update = profileUpdate(b.field, b.value, Number((d?.config as any)?.minAge) || 15);
  if (!update) throw new HttpError(400, 'bad_profile_field', 'Dato inválido');
  const now = new Date().toISOString();
  const next = { birth_date: node.birth_date, gender: node.gender, province: node.province, ...update };
  const complete = profileNeed(next).length === 0;
  await must(from('core', 'nodes').update({
    ...update, ...(complete && ['pending', 'waitlisted'].includes(node.status) ? { status: 'active' } : {}), last_active_at: now,
  }).eq('id', node.id), 'guardar perfil');
  if (complete) await from('drops', 'funnel_events').upsert({ node_id: node.id, step: 'onb_done', detail: '' }, { onConflict: 'node_id,step,detail', ignoreDuplicates: true });
  return { ok: true, complete };
}
