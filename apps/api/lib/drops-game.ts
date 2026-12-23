// Reglas de Drops sin base de datos (se prueban solas). Mismas reglas que el sandbox (server/node-domain.ts).

export const POLICY = {
  currency: 'USD',
  withdrawalMinimum: 10,
  minorAgeMinimum: 15,
  minorAgeMaximumExclusive: 18,
  minorCashEnabled: false, // nunca: un menor no cobra efectivo
  minorTicketsPerCashReward: 1,
} as const;

export type Reward = { cash: number; tickets: number; minor: number | null };

/** Lo que cobra un nodo por una carta. Menor: nunca plata; tickets explícitos o 1 por cada premio en plata. */
export function resolveReward(r: Reward, isMinor: boolean): { cash: number; tickets: number } {
  const cash = Math.max(0, Number(r.cash) || 0), tickets = Math.max(0, Math.floor(Number(r.tickets) || 0));
  if (!isMinor) return { cash, tickets };
  if (r.minor !== null && r.minor !== undefined) return { cash: 0, tickets: Math.max(0, Math.floor(r.minor)) };
  return { cash: 0, tickets: tickets > 0 ? tickets : cash > 0 ? POLICY.minorTicketsPerCashReward : 0 };
}

/** Premio que ve el jugador en la carta: plata si hay, si no tickets. */
/** Drops con edad mínima (config.minAge, ej. 18): sin edad cargada no se entra. */
export function ageAllowed(minAge: unknown, age: number | null) {
  const min = Number(minAge);
  if (!Number.isFinite(min) || min <= 0) return true;
  return age !== null && age >= min;
}

// ---------- Predicciones ("¿qué eligió la mayoría del club?") ----------
// Una carta "market" apunta a otra carta del Drop (content.ref = su etiqueta) y pregunta qué eligió la mayoría.
// Todas las opciones pagan lo mismo (content.payout tickets): sin precios ni apuesta, para que nadie conteste
// por la cuota. Acertar suma payout; errar no resta. Quién gana sale de lo que contestó el club: respuestas
// reales + un club simulado (content.sim en %, con content.simPlayers jugadores). Para pasar a solo real: simPlayers = 0.

export const MARKET_DEFAULT_PAYOUT = 50;

/** Lo que paga acertar: content.payout entre 1 y 1000; si no, 50. */
export function marketPayout(content: Record<string, any>) {
  const p = Math.round(Number(content?.payout));
  return Number.isFinite(p) && p >= 1 && p <= 1000 ? p : MARKET_DEFAULT_PAYOUT;
}

/** Las opciones del mercado son las de la carta a la que apunta. */
export function marketOutcomes(_content: Record<string, any>, refOptions: unknown[]) {
  return refOptions.map((o) => String(o)).filter(Boolean).map((label) => ({ label }));
}

/** La elección tal como la guardamos. Inválida: null. */
export function marketBet(content: Record<string, any>, raw: AnswerBody['market']) {
  const outcomes: { label: string }[] = Array.isArray(content.outcomes) ? content.outcomes : [];
  const i = Number(raw?.outcome_index);
  if (!Number.isInteger(i) || i < 0 || i >= outcomes.length) return null;
  return { outcome_index: i, outcome: outcomes[i].label };
}

/** Porcentaje del club por opción: respuestas reales + el club simulado. */
export function clubShares(realCounts: number[], simPct: unknown, simPlayers: unknown) {
  const n = realCounts.length;
  const sim: number[] = Array.isArray(simPct) ? simPct.map((x) => Math.max(0, Number(x) || 0)) : [];
  const simTotal = sim.slice(0, n).reduce((a, b) => a + b, 0);
  const simN = Math.max(0, Math.round(Number(simPlayers) || 0));
  const votes = realCounts.map((c, i) => c + (simTotal > 0 ? (simN * (sim[i] ?? 0)) / simTotal : 0));
  const total = votes.reduce((a, b) => a + b, 0);
  return votes.map((v) => (total > 0 ? Math.round((v / total) * 1000) / 10 : Math.round(1000 / Math.max(1, n)) / 10));
}

/** Gana la opción más elegida (empate: la primera). Acertar paga `payout`; errar, nada. */
export function settleMarket(bet: { outcome_index: number }, shares: number[], payout: number) {
  const winner = shares.reduce((b, s, i) => (s > shares[b] ? i : b), 0);
  const won = bet.outcome_index === winner;
  const paid = won ? payout : 0;
  return { winner, won, payout: paid, net: paid };
}

export function displayReward(r: { cash: number; tickets: number }) {
  if (r.cash > 0) return { type: 'coins' as const, value: r.cash };
  if (r.tickets > 0) return { type: 'tickets' as const, value: r.tickets };
  return undefined;
}

/** El multiplicador más alto que alcanzó: los checkpoints con índice menor a las cartas contestadas. */
export function multiplierFor(checkpoints: Record<string, { multiplier?: number }> | undefined, answered: number) {
  let m = 1;
  for (const [k, v] of Object.entries(checkpoints ?? {})) {
    const idx = Number(k), mult = Number(v?.multiplier);
    if (Number.isFinite(idx) && idx < answered && Number.isFinite(mult) && mult > m) m = mult;
  }
  return m;
}

export type AnswerRow = { position: number; reward_currency: 'cash_usd' | 'tickets' | null; reward_value: number; reward_granted: boolean; trap_correct: boolean | null; penalty: number };

/** Lo que se acredita al reclamar. Una trampa fallada resta tickets acumulados (nunca plata). El multiplicador solo multiplica tickets. */
/**
 * Lo que cobra la partida. `doubles`: manos de doble o nada ya jugadas; cada una duplica (ganó) o borra (perdió)
 * los tickets juntados ANTES de su posición. El multiplicador final se aplica después de todo.
 */
export function computeClaim(answers: AnswerRow[], multiplier: number, doubles: { position: number; won: boolean }[] = []) {
  let usd = 0, tickets = 0;
  const pending = [...doubles].sort((x, y) => x.position - y.position);
  const settle = (upTo: number) => {
    while (pending.length && pending[0].position < upTo) { const d = pending.shift()!; tickets = d.won ? tickets * 2 : 0; }
  };
  for (const a of [...answers].sort((x, y) => x.position - y.position)) {
    settle(a.position);
    if (a.trap_correct === false) { tickets = Math.max(0, tickets - (Number(a.penalty) || 0)); continue; }
    if (!a.reward_granted) continue;
    if (a.reward_currency === 'cash_usd') usd = Math.round((usd + Number(a.reward_value)) * 100) / 100;
    else if (a.reward_currency === 'tickets') tickets += Number(a.reward_value);
  }
  settle(Infinity);
  return { usd, tickets: Math.floor(tickets * Math.max(1, Number(multiplier) || 1)) };
}

export type VoiceAnswer = {
  transcript: string; stated: string | null; number: number | null; audio_path: string | null; speech_ms: number | null; words: number; first_word_ms: number | null;
  /** Carta de la máquina: qué marcó en secreto y cuánto tardó en decidirlo. */
  committed?: 'truth' | 'lie'; decision_ms?: number | null;
  /** Cómo contestó la carta de voz: hablando o escribiendo. */
  mode?: 'audio' | 'text';
};

/** Respuesta escrita en una carta de voz: sin espacios de más, hasta 500 letras; vacía = no contestó. */
export function cleanTypedAnswer(raw: unknown): string | null {
  const t = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
  return t || null;
}
export type HiloResult = { status: string; multiplier: number; steps: number; cards: number[]; decisions: string[] };

export type AnswerBody = {
  choice_index?: number | null; slider_value?: number | null; ranking_result?: unknown[] | null;
  rafaga_choices?: unknown[] | null; text_response?: string | null; choice?: string | null;
  voice?: VoiceAnswer | null; hilo?: HiloResult | null;
  /** Mercado: qué opción compró y cuántos tickets puso. El precio lo pone el servidor. */
  market?: { outcome_index?: unknown } | null;
  /** Detalle fino que manda el reproductor: latencia por ítem, toques, correcciones, apuesta, salidas de la app. */
  meta?: unknown;
  /** Escena de una experiencia (Drop 03): lo que eligió, el detalle por ítem y los tickets que puso. */
  scene?: SceneAnswer | null;
};

// ---------- Escenas: Drops que son una sola experiencia (Drop 03) ----------
// Cada escena es una carta en la base (formato 'scene'). La experiencia corre entera en el teléfono
// y manda una respuesta por escena. Los tickets los pone el servidor: la carta trae los que paga y,
// si la escena cuesta tickets (vetar a un invitado, apostar), solo se aceptan los montos de content.costs.

export type SceneAnswer = {
  /** La respuesta en palabras (lo que se ve en el panel). */
  answer?: unknown;
  /** Lo que eligió, crudo: canal, versión, número, etc. */
  data?: unknown;
  /** Escenas con varios ítems (ráfagas, la cita, qué canales ves): uno por ítem. */
  items?: unknown;
  /** Tickets que puso en esta escena (0 si no cuesta). */
  cost?: unknown;
};

const SCENE_TEXT_MAX = 300;
const cleanText = (v: unknown, max = SCENE_TEXT_MAX) => {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  return t || null;
};

/** Un objeto chico y sin rarezas (hasta 4 KB). */
function smallObject(raw: unknown, max = 4096): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const s = JSON.stringify(raw);
  if (!s || s.length > max || s === '{}') return null;
  return JSON.parse(s) as Record<string, unknown>;
}

/** Los ítems de una escena: hasta 12, cada uno con el ítem, la respuesta, el tiempo y de qué lado deslizó. */
export function sceneItems(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 12).map((x: any) => ({
    item: cleanText(x?.item, 200) ?? '',
    respuesta: cleanText(x?.respuesta, 120) ?? '—',
    ms: Number.isFinite(Number(x?.ms)) && x?.ms !== null ? Math.max(0, Math.round(Number(x.ms))) : null,
    ...(x?.lado ? { lado: cleanText(x.lado, 20) } : {}),
    ...(x?.descartado ? { descartado: true } : {}),
    ...(x?.sinRespuesta ? { sinRespuesta: true } : {}),
  }));
}

/** Cuánto puso en la escena. Solo vale un monto de content.costs; cualquier otro es un error. */
export function sceneCost(content: Record<string, any>, raw: unknown): number {
  const allowed: number[] = Array.isArray(content?.costs) ? content.costs.map(Number).filter((n: number) => Number.isInteger(n) && n >= 0) : [0];
  const cost = raw == null || raw === '' ? 0 : Number(raw);
  if (!Number.isInteger(cost) || !allowed.includes(cost)) throw new Error('scene_cost_invalid');
  return cost;
}

/**
 * Tickets extra por jugar bien una escena (content.bonus), calculados acá con lo que contestó: el teléfono no los manda.
 *  · { type: 'quiz', key: { ítem: respuesta correcta }, each }  → tantos por cada acierto;
 *  · { type: 'target', target, tiers: [{ within, tickets }] }   → según qué tan cerca quedó data.value.
 */
export function sceneBonus(content: Record<string, any>, scene: SceneAnswer | null | undefined): number {
  const b = content?.bonus;
  if (!b || typeof b !== 'object' || !scene) return 0;
  const whole = (n: unknown) => (Number.isInteger(n) && (n as number) > 0 ? (n as number) : 0);
  if (b.type === 'quiz' && b.key && typeof b.key === 'object') {
    const got = new Map(sceneItems(scene.items).map((x) => [x.item, x.respuesta]));
    return Object.entries(b.key).filter(([item, right]) => got.get(item) === right).length * whole(b.each);
  }
  if (b.type === 'target' && Array.isArray(b.tiers)) {
    const v = (scene.data as any)?.value;
    if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
    const off = Math.abs(v - Number(b.target));
    return Math.max(0, ...b.tiers.filter((t: any) => off <= Number(t?.within)).map((t: any) => whole(t?.tickets)));
  }
  return 0;
}

/** Tickets que deja la escena: lo que paga la carta, más lo que ganó jugando, menos lo que puso. Puede ser negativo. */
export function sceneTickets(base: number, content: Record<string, any>, scene: SceneAnswer | null | undefined) {
  return Math.round(Number(base) || 0) + sceneBonus(content, scene) - sceneCost(content, scene?.cost);
}

function sceneObservation(content: Record<string, any>, b: AnswerBody) {
  const sc = b.scene;
  if (!sc) return { kind: 'behavior', value: { timeout: true, viewed: false }, text: null, number: null };
  const items = sceneItems(sc.items);
  const data = smallObject(sc.data);
  const text = cleanText(sc.answer);
  const cost = Number(sc.cost) || 0;
  const value: Record<string, unknown> = { scene: Number(content?.scene) || null, ...(data ?? {}), ...(cost ? { cost } : {}) };
  // Con ítems, el panel los muestra como una ráfaga (una respuesta por ítem).
  if (items.length) { value.items = items; value.choices = items.map((i) => i.respuesta); }
  // Una escena de ordenar (data.order): queda como ranking, así el panel muestra la posición promedio de cada opción.
  if (Array.isArray(data?.order) && data.order.length > 1 && data.order.every((x) => typeof x === 'string')) return { kind: 'ranking', value, text: data.order.join(' > '), number: null };
  const num = typeof data?.value === 'number' ? data.value : null;
  return { kind: num !== null ? 'scale' : 'choice', value, text: items.length ? null : text, number: num };
}

/** El detalle fino, saneado: solo un objeto chico (hasta 4 KB), sin funciones ni anidamiento raro. Si no sirve, null. */
export function cleanMeta(raw: unknown): Record<string, unknown> | null {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return null; } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const s = JSON.stringify(v);
  if (!s || s.length > 4096 || s === '{}') return null;
  return JSON.parse(s) as Record<string, unknown>;
}

/** Cómo queda la respuesta en signal.observations (con el detalle fino en value.meta). */
export function observationOf(format: string, content: Record<string, any>, b: AnswerBody) {
  const o = observationCore(format, content, b);
  const meta = cleanMeta(b.meta);
  return meta ? { ...o, value: { ...(o.value as Record<string, unknown>), meta } } : o;
}

function observationCore(format: string, content: Record<string, any>, b: AnswerBody) {
  if (format === 'scene') return sceneObservation(content, b);
  const options: unknown[] = Array.isArray(content.options) ? content.options : [];
  if (format === 'voice') {
    const v = b.voice;
    if (!v) return { kind: 'voice', value: { silent: true }, text: null, number: null };
    const word = v.stated === 'a' ? content.optionA ?? 'A' : v.stated === 'b' ? content.optionB ?? 'B' : v.stated;
    return { kind: 'voice', value: { ...v }, text: word && !['open', 'unclear'].includes(word) ? String(word) : v.transcript || null, number: v.number };
  }
  if (format === 'market') {
    const bet = marketBet(content, b.market);
    if (!bet) return { kind: 'behavior', value: { timeout: true, viewed: false }, text: null, number: null };
    return { kind: 'bet', value: bet, text: bet.outcome, number: null };
  }
  if (format === 'mayor_menor') {
    const h = b.hilo;
    if (!h) return { kind: 'game_move', value: { status: 'timeout', multiplier: 1, steps: 0 }, text: 'no jugó', number: 1 };
    const text = h.status === 'busted' ? `perdió después de ${h.steps} aciertos` : h.status === 'timeout' ? 'no terminó' : `se plantó en x${h.multiplier}`;
    return { kind: 'game_move', value: { ...h }, text, number: h.multiplier };
  }
  if (typeof b.choice_index === 'number') {
    const option = options[b.choice_index] ?? null;
    return { kind: 'choice', value: { index: b.choice_index, option }, text: option == null ? String(b.choice_index) : String(option), number: b.choice_index };
  }
  if (typeof b.slider_value === 'number') return { kind: 'scale', value: { value: b.slider_value }, text: null, number: b.slider_value };
  if (Array.isArray(b.ranking_result)) return { kind: 'ranking', value: { order: b.ranking_result }, text: b.ranking_result.join(' > '), number: null };
  if (Array.isArray(b.rafaga_choices)) return { kind: 'choice', value: { choices: b.rafaga_choices }, text: null, number: null };
  if (b.choice === 'A' || b.choice === 'B') return { kind: 'choice', value: { side: b.choice }, text: b.choice, number: null };
  if (format === 'confesionario') return { kind: 'text', value: { submitted: true }, text: null, number: null };
  return { kind: 'behavior', value: { timeout: format !== 'dead_drop', viewed: format === 'dead_drop' }, text: null, number: null };
}

/** Qué tan bien coinciden las latencias que manda el teléfono con el tiempo real entre respuestas (0 = perfecto). */
export function consistencyOf(rows: { latency_ms: number | null; created_at: string }[]) {
  if (rows.length < 3) return null;
  const diffs: number[] = [];
  for (let i = 1; i < rows.length; i++) {
    const delta = Date.parse(rows[i].created_at) - Date.parse(rows[i - 1].created_at);
    if (delta < 100 || rows[i].latency_ms == null) continue;
    diffs.push(Math.abs(Number(rows[i].latency_ms) - delta));
  }
  if (diffs.length < 2) return null;
  return Math.min(1, diffs.reduce((a, b) => a + b, 0) / diffs.length / 10000);
}

export const normalizeWallet = (raw: unknown) => {
  const v = String(raw ?? '').trim().replace(/^@/, '').toLowerCase();
  return /^[a-z0-9._-]{3,80}$/.test(v) ? v : null;
};

/** Edad (años cumplidos) a fecha de nacimiento aproximada: hoy menos esa cantidad de años. */
export function birthDateFromAge(age: number, now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear() - age, now.getUTCMonth(), now.getUTCDate()));
  return d.toISOString().slice(0, 10);
}

/** "Provincia > Ciudad" o "Provincia — Ciudad". */
export function parseLocation(raw: unknown) {
  const s = String(raw ?? '').trim();
  if (!s) return { province: null, city: null };
  const [p, c] = s.split(/\s*(?:>|—|-)\s*/);
  return { province: p?.slice(0, 80) || null, city: c?.slice(0, 80) || null };
}

// ---------- Mayor o menor ----------
export const HILO_LADDER = [1.5, 2, 3, 5, 10];
export type Hand = { cards: number[]; decisions: string[]; status: 'playing' | 'stood' | 'busted' | 'timeout'; multiplier: number };
export type HiloAction = 'start' | 'higher' | 'lower' | 'stand';

const okGuess = (cur: number, next: number, g: string) => (g === 'higher' ? next >= cur : next <= cur);

/** Un paso de la mano. El servidor saca la carta; el teléfono solo ve la que tiene enfrente. Reintentos no sacan otra carta. */
export function hiloStep(hand: Hand | null, action: HiloAction, ladder: number[] = HILO_LADDER, draw: () => number = () => 1 + Math.floor(Math.random() * 13), atStep?: number, firstDraw: () => number = draw): Hand {
  const h: Hand = hand ? { ...hand, cards: [...hand.cards], decisions: [...hand.decisions] } : { cards: [firstDraw()], decisions: [], status: 'playing', multiplier: 1 };
  if (action === 'start' || h.status !== 'playing') return h;
  if (typeof atStep === 'number' && atStep < h.decisions.length) return h;
  if (action === 'stand') return { ...h, status: 'stood' };
  const cur = h.cards[h.cards.length - 1], next = draw();
  h.cards.push(next);
  h.decisions.push(action);
  if (!okGuess(cur, next, action)) return { ...h, status: 'busted', multiplier: 1 };
  const step = h.decisions.length;
  return { ...h, multiplier: ladder[Math.min(step, ladder.length) - 1], status: step >= ladder.length ? 'stood' : 'playing' };
}

/** Lo que ve el jugador de la mano. */
export function hiloView(h: Hand, ladder: number[] = HILO_LADDER) {
  const steps = h.status === 'busted' ? h.decisions.length - 1 : h.decisions.length;
  const lastOk = h.decisions.length === 0 ? null : h.status !== 'busted';
  return {
    card: h.status === 'busted' ? h.cards[h.cards.length - 2] : h.cards[h.cards.length - 1],
    next: h.decisions.length ? h.cards[h.cards.length - 1] : null,
    ok: lastOk, step: steps, multiplier: h.multiplier, ladder, done: h.status !== 'playing', busted: h.status === 'busted',
  };
}

/**
 * Las manos de mayor o menor vienen en tres sabores (`content.mode`):
 * - `ladder` (por defecto): escalera de multiplicadores, te plantás cuando querés.
 * - `multiplier`: una sola carta; si acertás, se activa el multiplicador de la escalera (ej. x1.5) para toda la partida.
 * - `double`: doble o nada; una sola carta; si acertás se duplican los tickets que llevás, si errás se pierden. Podés pasar.
 */
export type HiloMode = 'ladder' | 'multiplier' | 'double';
export function hiloMode(content: { mode?: unknown } | null | undefined): HiloMode {
  return content?.mode === 'double' || content?.mode === 'multiplier' ? content.mode : 'ladder';
}
/** Escalera de la mano según el modo: doble o nada siempre es x2 en un paso; multiplicador, un solo paso. */
export function hiloLadder(content: { mode?: unknown; ladder?: unknown } | null | undefined): number[] {
  const mode = hiloMode(content);
  if (mode === 'double') return [2];
  const raw = Array.isArray(content?.ladder) && content.ladder.length && content.ladder.every((x: unknown) => Number(x) > 1) ? content.ladder.map(Number).slice(0, 8) : HILO_LADDER;
  return mode === 'multiplier' ? raw.slice(0, 1) : raw;
}
/**
 * Mano arreglada a favor: si la carta tiene `alwaysWin`, la carta que sale siempre le da la razón al jugador
 * (mayor si dijo mayor, menor si dijo menor). Sirve para que la primera mano se gane y enganche.
 */
export function winningDraw(current: number, guess: string, rnd: () => number = Math.random) {
  const lo = guess === 'higher' ? current : 1;
  const hi = guess === 'higher' ? 13 : current;
  return () => lo + Math.floor(rnd() * (hi - lo + 1));
}

/** Primera carta: si la carta pide un rango (ej. [6, 9]), sale de ahí para que la apuesta sea pareja. */
export function firstCardDraw(content: { firstCard?: unknown } | null | undefined, rnd: () => number = Math.random) {
  const r = content?.firstCard;
  const lo = Array.isArray(r) ? Math.max(1, Math.min(13, Math.round(Number(r[0])))) : 1;
  const hi = Array.isArray(r) ? Math.max(lo, Math.min(13, Math.round(Number(r[1])))) : 13;
  return () => lo + Math.floor(rnd() * (hi - lo + 1));
}

/** Multiplicador final de la partida: checkpoints por avanzar × lo que se ganó en las manos de mayor o menor (sin las de doble o nada). */
export const sessionMultiplier = (checkpoint: number, hands: { status: string; multiplier: number }[]) =>
  Math.round(hands.reduce((m, h) => (h.status === 'stood' ? m * Math.max(1, Number(h.multiplier) || 1) : m), checkpoint) * 100) / 100;

// ---------- La máquina dentro del Drop ----------
// Cartas de voz con `detector: true`: antes de hablar el jugador marca en secreto VERDAD o MENTIRA.
// Tiene que mentir exactamente `lies` veces en el Drop. Al cerrar, la máquina acusa `lies` cartas
// comparando cómo habló en cada una (dudó más, arrancó tarde, habló menos, rellenó).
// Te agarra si encuentra TODAS tus mentiras; si se le escapa al menos una, zafaste.

export type DetectorConfig = { lies: number; winTickets: number; loseTickets: number };
export const DEFAULT_DETECTOR: DetectorConfig = { lies: 1, winTickets: 150, loseTickets: 50 };

export function detectorConfig(raw: unknown): DetectorConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const n = (v: unknown, d: number) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : d);
  return { lies: Math.max(1, n(r.lies, DEFAULT_DETECTOR.lies)), winTickets: n(r.winTickets, DEFAULT_DETECTOR.winTickets), loseTickets: n(r.loseTickets, DEFAULT_DETECTOR.loseTickets) };
}

export type DetectorItem = { position: number; committed: 'truth' | 'lie'; decision_ms: number | null; onset_ms: number | null; speech_ms: number | null; fillers: number };
export type DetectorResult = {
  lies: number[]; accused: number[]; caught: number; verdict: 'caught' | 'escaped';
  reason: { position: number; kind: 'decision' | 'onset' | 'speech' | 'fillers'; value: number | null };
  tickets: number;
};

const WEIGHTS = { decision: 1.2, onset: 1.0, speech: 0.5, fillers: 0.6 } as const;
type Feature = keyof typeof WEIGHTS;
const FEATURE_OF: Record<Feature, keyof DetectorItem> = { decision: 'decision_ms', onset: 'onset_ms', speech: 'speech_ms', fillers: 'fillers' };

function zscores(items: DetectorItem[], f: keyof DetectorItem) {
  const vals = items.map((i) => Number(i[f])).filter((v) => Number.isFinite(v));
  const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  const sd = vals.length ? Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length) : 0;
  return items.map((i) => { const v = Number(i[f]); return sd > 0 && Number.isFinite(v) ? (v - mean) / sd : 0; });
}

// Desempate estable: la misma partida acusa siempre igual.
function jitter(seed: string, salt: number) {
  let h = 2166136261;
  for (const ch of `${seed}:${salt}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1e5;
}

/** Qué cartas acusa la máquina y cómo le fue al jugador. Hace falta al menos dos cartas para comparar. */
export function detectorOutcome(items: DetectorItem[], cfg: DetectorConfig, seed = ''): DetectorResult | null {
  if (items.length < 2) return null;
  const z: Record<Feature, number[]> = {
    decision: zscores(items, 'decision_ms'), onset: zscores(items, 'onset_ms'), fillers: zscores(items, 'fillers'),
    // Mentir suele salir más corto: hablar menos que en el resto suma sospecha.
    speech: zscores(items, 'speech_ms').map((v) => -v),
  };
  const scored = items.map((it, i) => {
    let score = 0, top: Feature = 'decision', topVal = -Infinity;
    for (const f of Object.keys(WEIGHTS) as Feature[]) {
      const c = z[f][i] * WEIGHTS[f];
      score += c;
      if (c > topVal) { topVal = c; top = f; }
    }
    return { position: it.position, score: score + jitter(seed, it.position), reason: top, value: it[FEATURE_OF[top]] as number | null };
  });
  const howMany = Math.min(cfg.lies, items.length - 1);
  const picks = [...scored].sort((a, b) => b.score - a.score).slice(0, howMany).sort((a, b) => a.position - b.position);
  const lies = items.filter((i) => i.committed === 'lie').map((i) => i.position);
  const caught = picks.filter((p) => lies.includes(p.position)).length;
  const verdict = lies.length > 0 && caught >= lies.length ? 'caught' : 'escaped';
  const first = picks[0];
  return {
    lies, accused: picks.map((p) => p.position), caught, verdict,
    reason: { position: first.position, kind: first.reason, value: first.value },
    tickets: verdict === 'escaped' ? cfg.winTickets : -cfg.loseTickets,
  };
}

const nf = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });

/** La acusación, en palabras. `label` es cómo se nombra la carta ("la segunda"). */
export function detectorReason(r: DetectorResult, label: (position: number) => string) {
  const { kind, value, position } = r.reason;
  const at = label(position);
  switch (kind) {
    case 'decision': return value != null ? `En ${at} dudaste ${nf.format(value / 1000)} segundos antes de decidir.` : `En ${at} dudaste antes de decidir.`;
    case 'onset': return value != null ? `En ${at} tardaste ${nf.format(value / 1000)} segundos en arrancar a hablar.` : `En ${at} arrancaste tarde.`;
    case 'speech': return `En ${at} hablaste menos que en las otras.`;
    case 'fillers': return `En ${at} rellenaste con "eh" y "este".`;
  }
}

const ORDINAL = ['la primera', 'la segunda', 'la tercera', 'la cuarta', 'la quinta', 'la sexta'];

/** Cómo se nombra una carta de la máquina en el veredicto: su `detectorLabel` ("la del famoso") o, si no tiene, el orden. */
export function detectorLabel(content: { detectorLabel?: unknown } | null | undefined, position: number) {
  const own = typeof content?.detectorLabel === 'string' ? content.detectorLabel.trim() : '';
  return own || (ORDINAL[position - 1] ?? `la ${position}`);
}

/** Lo que la máquina dice en una carta del veredicto. */
export type DetectorCard = { position: number; text: string; label: string; said: string; lied: boolean; accused: boolean };
export type DetectorVerdictOut = DetectorResult & { text: string; lie_labels: string[]; cards: DetectorCard[] };

/** Los únicos textos que la voz de BRUTAL puede decir en un Drop: las cartas de voz (su `speakText` si lo tienen) y la presentación de la máquina. */
export function voiceScript(cards: { format: string; content?: Record<string, any> | null }[]) {
  const out: string[] = [];
  for (const c of cards) {
    const content = c.content ?? {};
    if (c.format === 'voice' && content.speak !== false && (content.speakText || content.text)) out.push(String(content.speakText || content.text));
    if (c.format === 'dead_drop' && content.machine === true && typeof content.speakText === 'string' && content.speakText) out.push(content.speakText);
  }
  return out;
}

/** Cuántas mentiras le quedan y si en la próxima carta está obligado. */
export function detectorBudget(total: number, lies: number, committed: ('truth' | 'lie')[]) {
  const used = committed.filter((c) => c === 'lie').length;
  const remainingLies = Math.max(0, lies - used);
  const remainingItems = Math.max(0, total - committed.length);
  return { remainingLies, remainingItems, mustLie: remainingLies > 0 && remainingLies >= remainingItems, mustTell: remainingLies <= 0 };
}

/** Tickets de la partida con lo que dio la máquina: nunca por debajo de cero. */
export function applyDetector(tickets: number, result: DetectorResult | null | undefined) {
  if (!result) return tickets;
  return Math.max(0, tickets + (Number(result.tickets) || 0));
}

// ---------- Link de grupo ----------
// Origen: `?de=grupo1` en el link dice por dónde llegó cada uno. Los reenvíos usan `r-<código del que lo pasó>`.

/** Etiqueta de origen tal como se guarda: minúsculas, letras, números, guion y guion bajo, hasta 40. */
export function cleanSource(raw: unknown): string | null {
  const s = String(raw ?? '').trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  return s || null;
}

/** Código de reenvío de un jugador: sale de su id, no dice nada de él. */
export const refSource = (nodeId: string) => `r-${nodeId.replace(/-/g, '').slice(0, 8)}`;

// Un solo link para muchos: cada uno pone un apodo y queda como un nodo de prueba separado.
// Los nodos de grupo llevan un teléfono inventado (+999…) para no confundirse con números reales.

export type JoinConfig = { code: string; open: boolean; max: number };

export function joinConfig(raw: unknown): JoinConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const code = String(r.code ?? '').trim().toLowerCase();
  if (!/^[a-z0-9-]{3,40}$/.test(code)) return null;
  const max = Number(r.max);
  return { code, open: r.open !== false, max: Number.isFinite(max) && max > 0 ? Math.min(500, Math.floor(max)) : 50 };
}

/** Apodo de una persona del grupo: 2 a 20 caracteres visibles, sin saltos de línea. */
export function cleanNickname(raw: unknown) {
  const s = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
  return s.length >= 2 ? s : null;
}

export const GUEST_PREFIX = '+999';
export function guestPhone(rand: () => number = Math.random) {
  let digits = '';
  for (let i = 0; i < 11; i++) digits += Math.floor(rand() * 10);
  return `${GUEST_PREFIX}${digits}`;
}
export const isGuestPhone = (phone: string | null | undefined) => Boolean(phone && phone.startsWith(GUEST_PREFIX));

// ---------- Entrada web (anuncios) y reclamo por WhatsApp ----------
// Se juega sin WhatsApp; al final la persona manda un código al bot y recién ahí los tickets quedan a su nombre.

/** Tickets que gana quien invita, por cada amigo que juega el Drop con su link y reclama por WhatsApp. */
export const REFERRAL_TICKETS = 100;

const CLAIM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I
export function newClaimCode(rand: () => number = Math.random) {
  let s = '';
  for (let i = 0; i < 6; i++) s += CLAIM_ALPHABET[Math.floor(rand() * CLAIM_ALPHABET.length)];
  return s;
}

/** Busca "#K7Q2XM" en el mensaje (el texto que deja armado el botón). Mayúsculas o minúsculas da igual. */
export function parseClaimCode(text: string | null | undefined): string | null {
  const m = String(text ?? '').toUpperCase().match(/#\s?([A-HJ-NP-Z2-9]{6})(?![A-Z0-9])/);
  return m ? m[1] : null;
}

/** El mensaje que deja armado el botón de reclamo. */
export const claimPrefill = (code: string) => `Quiero mis Golden Tickets de BRUTAL 🎟 #${code}`;

export function whatsappUrl(number: string, text: string) {
  return `https://wa.me/${number.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

/** Código público para el link de invitación: 6 letras/números en minúscula. */
export function newReferralCode(rand: () => number = Math.random) {
  return newClaimCode(rand).toLowerCase();
}
export const cleanReferral = (raw: unknown) => { const s = String(raw ?? '').trim().toLowerCase(); return /^[a-z0-9]{6}$/.test(s) ? s : null; };

/** El Drop que pide el link (/jugar?drop=<slug>), o null. */
export const cleanDropSlug = (raw: unknown) => { const s = String(raw ?? '').trim().toLowerCase(); return /^[a-z0-9-]{3,80}$/.test(s) ? s : null; };

/**
 * Las cartas en el orden de una partida. Al cambiarle el orden a un Drop en juego, config.previousOrders guarda el
 * anterior ({ through: última versión que lo usó, cards: etiquetas }): quien ya había empezado termina con el suyo.
 */
export function orderForVersion<T extends { questions: { label: string } }>(cards: T[], config: any, version: number): T[] {
  const orders = (Array.isArray(config?.previousOrders) ? config.previousOrders : []) as { through: number; cards: string[] }[];
  const own = orders.filter((o) => Number(o?.through) >= version && Array.isArray(o.cards)).sort((a, b) => a.through - b.through)[0];
  if (!own) return cards;
  const at = new Map(own.cards.map((label, i) => [label, i]));
  // Si desde entonces entró o salió alguna carta, ese orden ya no sirve.
  if (at.size !== cards.length || cards.some((c) => !at.has(c.questions.label))) return cards;
  return [...cards].sort((a, b) => at.get(a.questions.label)! - at.get(b.questions.label)!);
}

/** ¿Se puede caer directo en la primera carta? Experiencia sin placa de inicio y con edad, zona y género adentro. */
export const directEntry = (cfg: any) => Boolean(cfg?.experience?.src) && inlineOnboarding(cfg) && (!cfg?.splash || cfg.splash.mode === 'none');

/** De los Drops en juego (el último publicado primero), el primero que no terminó; si los terminó todos, el último publicado. */
export function pickDrop<T extends { id: string }>(live: T[], completed: string[]): T | null {
  return live.find((d) => !completed.includes(d.id)) ?? live[0] ?? null;
}

/** Canal de adquisición de un invitado web: "ads:<campaña>" o "web". */
export const webChannel = (source: string | null) => (source ? `ads:${source}`.slice(0, 60) : 'web');

export type PrizeInfo = { title: string | null; lines?: string[]; drawDate: string | null; ticketsPerChance: number };

/** "3 DAY PASS para LOLLAPALOOZA" (lo que se sortea, en una frase). */
export function prizePhrase(p: PrizeInfo | null) {
  if (!p) return null;
  const what = (p.lines ?? []).map((l) => l.trim()).filter(Boolean).join(' + ');
  if (what && p.title) return `${what} para ${p.title}`;
  return what || p.title || null;
}
type Holder = { nickname: string | null; tickets: number; prize: PrizeInfo | null; inviteUrl: string; referralTickets: number };
export type WebClaimReply =
  | ({ status: 'credited' } & Holder)
  | ({ status: 'already_yours' } & Holder)
  | { status: 'already_played' }
  | { status: 'used_by_other' };

/**
 * Lo que contesta el bot cuando alguien manda su código: cuántos tickets tiene, cuándo sorteamos,
 * que al ganador le avisamos por WhatsApp, y su link para invitar (+100 por amigo que juega el Drop).
 */
export function webClaimText(r: WebClaimReply) {
  if (r.status === 'used_by_other') return 'Ese código ya lo reclamó otro número. Si es un error, escribinos acá.';
  if (r.status === 'already_played') return 'Ese número ya había jugado este Drop, así que los tickets de esta partida no se suman.';
  const hi = r.nickname ? `Listo, ${r.nickname}. Tus tickets están a tu nombre.` : 'Listo. Tus tickets están a tu nombre.';
  const per = r.prize?.ticketsPerChance || 100;
  const chances = Math.floor(r.tickets / per);
  const have = `Tenés ${r.tickets.toLocaleString('es-AR')} Golden Tickets 🎟${chances > 0 ? ` (${chances} ${chances === 1 ? 'chance' : 'chances'})` : ''}.`;
  const what = prizePhrase(r.prize);
  const prize = what ? `Premio: ${what}.${r.prize?.drawDate ? ` Sorteo el ${r.prize.drawDate}.` : ''}` : r.prize?.drawDate ? `Sorteo el ${r.prize.drawDate}.` : null;
  const rules = `${per} tickets = 1 chance. Al ganador le avisamos por acá, por WhatsApp.`;
  const cta = `¿Querés más chances? Por cada amigo que juegue el Drop con tu link sumás +${r.referralTickets} tickets.\n👇 Reenviá el mensaje de abajo a tus grupos, o mandáselo directo a tus amigos desde acá:\n${shareUrl(r.inviteUrl)}`;
  return [hi, '', have, ...(prize ? [prize] : []), rules, '', cta, '', 'Para no recibir más mensajes, escribí BAJA.'].join('\n');
}

/** Segundo mensaje después del reclamo: escrito en primera persona para reenviarlo tal cual.
 *  La imagen la pone WhatsApp sola (vista previa del link de /jugar). */
export function shareText(p: { prize: PrizeInfo | null; inviteUrl: string }) {
  const title = p.prize?.title ? p.prize.title.charAt(0) + p.prize.title.slice(1).toLowerCase() : null;
  const hook = title ? `3 minutos de preguntas incómodas y entrás al sorteo de entradas para ${title} 🎟` : '3 minutos de preguntas incómodas y sumás chances en el sorteo de BRUTAL 🎟';
  return `${hook}\nJugá acá 👉 ${p.inviteUrl}`;
}

/** drops.brutal.lat/compartir?r=… abre WhatsApp para elegir a quién mandárselo, con el texto ya escrito. */
export function shareUrl(inviteUrl: string) {
  try {
    const u = new URL(inviteUrl);
    const r = u.searchParams.get('r');
    const drop = u.searchParams.get('drop');
    return r ? `${u.origin}/compartir?${drop ? `drop=${encodeURIComponent(drop)}&` : ''}r=${encodeURIComponent(r)}` : inviteUrl;
  } catch {
    return inviteUrl;
  }
}

/** Aviso al que invitó: cuánto suma, cuántas chances lleva y cuánto le falta para la próxima. */
export function referralText(v: { friend: string | null; tickets: number; total?: number | null; perChance?: number | null }) {
  const who = v.friend ? `${v.friend} jugó` : 'Un amigo jugó';
  const head = `🎟 ${who} el Drop con tu link: +${v.tickets} Golden Tickets para vos.`;
  if (v.total == null || v.total <= 0) return `${head}\nEscribí RANKING para ver cómo vas.`;
  const per = v.perChance && v.perChance > 0 ? v.perChance : 100;
  const chances = Math.floor(v.total / per);
  const missing = per - (v.total % per);
  const now = `Ya tenés ${v.total.toLocaleString('es-AR')} tickets (${chances} ${chances === 1 ? 'chance' : 'chances'}).`;
  const next = missing <= v.tickets ? 'Otro amigo y sumás una chance más.' : `Te faltan ${missing} para la próxima chance.`;
  return `${head}\n${now} ${next}\nSeguí reenviando tu link 👆`;
}

/** El premio del Drop (reveal.prize) como lo usa el bot. */
export function prizeInfo(config: Record<string, any> | null | undefined): PrizeInfo | null {
  const p = config?.reveal?.prize;
  if (!p || typeof p !== 'object') return null;
  const n = Number(p.ticketsPerChance);
  const lines = Array.isArray(p.lines) ? p.lines.map((l: unknown) => String(l)).filter((l: string) => l.trim()) : [];
  return { title: p.title ? String(p.title) : null, lines, drawDate: p.drawDate ? String(p.drawDate) : null, ticketsPerChance: Number.isFinite(n) && n > 0 ? n : 100 };
}

/** Lo que contesta el bot cuando alguien escribe para jugar (JUGAR, el botón de un anuncio, etc.). */
export function pitchText(p: { prize: PrizeInfo | null; link: string; ready: boolean }) {
  const what = prizePhrase(p.prize);
  const per = p.prize?.ticketsPerChance || 100;
  const head = 'BRUTAL: preguntas random, caos y dilemas. Son unos minutos.';
  const how = what
    ? `Cada respuesta suma Golden Tickets 🎟 y ${per} tickets = 1 chance en el sorteo de ${what}${p.prize?.drawDate ? ` (sorteo el ${p.prize.drawDate})` : ''}.`
    : 'Cada respuesta suma Golden Tickets 🎟 para el ranking.';
  const go = p.ready ? 'Tu Drop te está esperando:' : 'Arrancá acá (primero tres datos, diez segundos):';
  return `${head}\n${how}\n\n${go}\n${p.link}\n\nEl link es tuyo, no lo pases. Para no recibir más mensajes, escribí BAJA.`;
}

/** Primer mensaje exacto de un anuncio "clic a WhatsApp" (JUGAR): así se distingue de quien escribe por su cuenta. */
export function whatsappChannel(text: string | null | undefined) {
  const t = String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ');
  return t === 'JUGAR' ? 'ads:whatsapp-jugar' : 'whatsapp';
}

/**
 * Robots que abren el link para armar la vista previa (Facebook, Instagram, WhatsApp, X…) o para indexarlo.
 * No son gente: no se crea nodo ni cuentan en el embudo.
 */
export function isCrawler(userAgent: string | null | undefined) {
  const ua = String(userAgent ?? '');
  if (!ua.trim()) return true;
  return /facebookexternalhit|facebot|meta-externalagent|meta-externalfetcher|whatsapp\/|telegrambot|twitterbot|slackbot|discordbot|linkedinbot|pinterest|skypeuripreview|embedly|googlebot|google-inspectiontool|bingbot|applebot|yandex|duckduckbot|headlesschrome|lighthouse|crawler|spider|\bbot\b/i.test(ua);
}

// ---------- Perfil dentro del Drop (onboarding intercalado) ----------
export const PROFILE_GENDERS = ['Hombre', 'Mujer', 'No binario', 'Prefiero no decir'];
export const PROFILE_ZONES = ['CABA', 'GBA Norte', 'GBA Sur', 'GBA Oeste', 'Interior'];

/** El Drop pregunta edad, género y zona entre las escenas, sin pantalla previa (config.onboarding.mode = 'inline'). */
export function inlineOnboarding(config: unknown) {
  return (config as any)?.onboarding?.mode === 'inline';
}

/** Qué le falta al perfil: lo que el Drop tiene que preguntar entre escenas. */
export function profileNeed(n: { birth_date?: string | null; gender?: string | null; province?: string | null }) {
  return [...(n.birth_date ? [] : ['age']), ...(n.gender ? [] : ['gender']), ...(n.province ? [] : ['zone'])];
}

/**
 * Edad mínima del Drop. Con el onboarding intercalado la edad todavía no está cargada al entrar: se deja jugar
 * y se pregunta adentro (el deslizador arranca en la edad mínima). Con edad cargada manda la regla de siempre.
 */
export function ageGate(config: unknown, age: number | null) {
  if (age === null && inlineOnboarding(config)) return true;
  return ageAllowed((config as any)?.minAge, age);
}

/** Un dato del perfil contestado dentro del Drop: lo que se guarda en el nodo, o null si no es válido. */
export function profileUpdate(field: unknown, value: unknown, minAge = 15, now = new Date()) {
  if (field === 'age') {
    const age = Number.parseInt(String(value ?? ''), 10);
    return age >= Math.max(15, minAge) && age <= 35 ? { birth_date: birthDateFromAge(age, now) } : null;
  }
  if (field === 'gender') return PROFILE_GENDERS.includes(String(value)) ? { gender: String(value) } : null;
  if (field === 'zone') return PROFILE_ZONES.includes(String(value)) ? { province: String(value), city: null } : null;
  return null;
}
