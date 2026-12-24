import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hiloStep, hiloView, sessionMultiplier, birthDateFromAge, computeClaim, consistencyOf, multiplierFor, normalizeWallet, observationOf, parseLocation, resolveReward } from './drops-game.ts';
import { ageAllowed } from './drops-game.ts';

test('un menor nunca cobra plata', () => {
  assert.deepEqual(resolveReward({ cash: 0.2, tickets: 0, minor: null }, true), { cash: 0, tickets: 1 });
  assert.deepEqual(resolveReward({ cash: 0.2, tickets: 0, minor: 5 }, true), { cash: 0, tickets: 5 });
  assert.deepEqual(resolveReward({ cash: 0, tickets: 30, minor: null }, true), { cash: 0, tickets: 30 });
  assert.deepEqual(resolveReward({ cash: 0.2, tickets: 0, minor: null }, false), { cash: 0.2, tickets: 0 });
});

test('trampa fallada resta tickets y el multiplicador solo multiplica tickets', () => {
  const r = computeClaim([
    { position: 0, reward_currency: 'tickets', reward_value: 50, reward_granted: true, trap_correct: null, penalty: 0 },
    { position: 1, reward_currency: 'cash_usd', reward_value: 0.25, reward_granted: true, trap_correct: null, penalty: 0 },
    { position: 2, reward_currency: null, reward_value: 0, reward_granted: false, trap_correct: false, penalty: 30 },
    { position: 3, reward_currency: 'tickets', reward_value: 10, reward_granted: false, trap_correct: null, penalty: 0 },
  ], 1.5);
  assert.deepEqual(r, { usd: 0.25, tickets: 30 });
});

test('multiplicador: el más alto ya alcanzado', () => {
  assert.equal(multiplierFor({ '4': { multiplier: 1.25 }, '9': { multiplier: 1.5 } }, 10), 1.5);
  assert.equal(multiplierFor({ '4': { multiplier: 1.25 }, '9': { multiplier: 1.5 } }, 6), 1.25);
  assert.equal(multiplierFor(undefined, 6), 1);
});

test('respuestas a observaciones', () => {
  assert.equal(observationOf('choice', { options: ['Sí', 'No'] }, { choice_index: 1 }).text, 'No');
  assert.equal(observationOf('slider', {}, { slider_value: 7 }).kind, 'scale');
  assert.equal(observationOf('trap', {}, {}).kind, 'behavior');
});

test('varios', () => {
  assert.equal(normalizeWallet('@Nacho.Brutal'), 'nacho.brutal');
  assert.equal(normalizeWallet('a'), null);
  assert.equal(birthDateFromAge(20, new Date('2026-10-24T12:00:00Z')), '2006-10-24');
  assert.deepEqual(parseLocation('Buenos Aires > La Plata'), { province: 'Buenos Aires', city: 'La Plata' });
  assert.equal(consistencyOf([{ latency_ms: 1, created_at: '2026-01-01T00:00:00Z' }]), null);
});

test('mayor o menor: acierta, se planta, y un reintento no saca otra carta', () => {
  const deck = [7, 9, 9, 2];
  const draw = () => deck.shift()!;
  let h = hiloStep(null, 'start', undefined, draw);
  assert.deepEqual(h.cards, [7]);
  h = hiloStep(h, 'higher', undefined, draw, 0);
  assert.equal(h.multiplier, 1.5);
  h = hiloStep(h, 'higher', undefined, draw, 0); // reintento del paso 0
  assert.equal(h.cards.length, 2);
  h = hiloStep(h, 'higher', undefined, draw, 1); // 9 -> 9: empate cuenta
  assert.equal(h.multiplier, 2);
  h = hiloStep(h, 'stand');
  assert.equal(h.status, 'stood');
  assert.equal(hiloView(h).card, 9);
});

test('mayor o menor: si erra pierde el multiplicador', () => {
  const deck = [10, 3];
  const h = hiloStep(hiloStep(null, 'start', undefined, () => deck.shift()!), 'higher', undefined, () => deck.shift()!);
  assert.equal(h.status, 'busted');
  assert.equal(h.multiplier, 1);
  const v = hiloView(h);
  assert.deepEqual([v.card, v.next, v.ok, v.step], [10, 3, false, 0]);
});

test('multiplicador final: checkpoints por las manos ganadas', () => {
  assert.equal(sessionMultiplier(1.5, [{ status: 'stood', multiplier: 2 }, { status: 'busted', multiplier: 1 }]), 3);
  assert.equal(sessionMultiplier(1, []), 1);
});

test('voz y mayor o menor como observación', () => {
  const v = observationOf('voice', { optionA: 'Oficina', optionB: 'Remoto' }, { voice: { transcript: 'remoto obvio', stated: 'b', number: null, audio_path: 'x', speech_ms: 900, words: 2, first_word_ms: 300 } });
  assert.equal(v.kind, 'voice');
  assert.equal(v.text, 'Remoto');
  const g = observationOf('mayor_menor', {}, { hilo: { status: 'stood', multiplier: 3, steps: 3, cards: [], decisions: [] } });
  assert.equal(g.text, 'se plantó en x3');
});

// ---------- La máquina dentro del Drop ----------
import { applyDetector, detectorBudget, detectorConfig, detectorLabel, detectorOutcome, detectorReason, voiceScript, DEFAULT_DETECTOR } from './drops-game.ts';

const item = (position: number, committed: 'truth' | 'lie', f: Partial<{ decision_ms: number; onset_ms: number; speech_ms: number; fillers: number }> = {}) =>
  ({ position, committed, decision_ms: 900, onset_ms: 600, speech_ms: 9000, fillers: 0, ...f });

test('la máquina acusa la carta donde más dudó y acierta', () => {
  const r = detectorOutcome([item(1, 'truth'), item(2, 'lie', { decision_ms: 4200, speech_ms: 3000 }), item(3, 'truth')], DEFAULT_DETECTOR, 'partida');
  assert.ok(r);
  assert.deepEqual(r.accused, [2]);
  assert.equal(r.verdict, 'caught');
  assert.equal(r.tickets, -50);
  assert.equal(r.reason.position, 2);
  assert.match(detectorReason(r, (p) => `la ${p}`), /En la 2 /);
});

test('si la mentira pasó desapercibida, zafó y cobra el bonus', () => {
  const r = detectorOutcome([item(1, 'truth', { decision_ms: 5000 }), item(2, 'lie'), item(3, 'truth')], DEFAULT_DETECTOR, 'partida');
  assert.ok(r);
  assert.deepEqual(r.accused, [1]);
  assert.equal(r.verdict, 'escaped');
  assert.equal(r.tickets, 150);
});

test('la misma partida se acusa siempre igual, y con una sola carta no hay máquina', () => {
  const items = [item(1, 'truth'), item(2, 'lie'), item(3, 'truth')];
  assert.deepEqual(detectorOutcome(items, DEFAULT_DETECTOR, 'x')?.accused, detectorOutcome(items, DEFAULT_DETECTOR, 'x')?.accused);
  assert.equal(detectorOutcome([item(1, 'lie')], DEFAULT_DETECTOR), null);
});

const TWO = { ...DEFAULT_DETECTOR, lies: 2 };

test('dos mentiras en tres: te agarra solo si encuentra las dos', () => {
  const both = detectorOutcome([item(1, 'lie', { decision_ms: 4000 }), item(2, 'truth'), item(3, 'lie', { onset_ms: 3000 })], TWO, 'p');
  assert.ok(both);
  assert.deepEqual(both.accused, [1, 3]);
  assert.equal(both.caught, 2);
  assert.equal(both.verdict, 'caught');
  const one = detectorOutcome([item(1, 'lie', { decision_ms: 4000 }), item(2, 'truth', { onset_ms: 3000 }), item(3, 'lie')], TWO, 'p');
  assert.ok(one);
  assert.deepEqual(one.accused, [1, 2]);
  assert.equal(one.caught, 1);
  assert.equal(one.verdict, 'escaped');
  assert.equal(one.tickets, 150);
});

test('las cartas de la máquina se nombran por lo que preguntan', () => {
  assert.equal(detectorLabel({ detectorLabel: 'la del famoso' }, 1), 'la del famoso');
  assert.equal(detectorLabel({}, 2), 'la segunda');
  assert.equal(detectorLabel(null, 9), 'la 9');
});

test('la voz solo dice las cartas de voz y la presentación de la máquina', () => {
  assert.deepEqual(voiceScript([
    { format: 'voice', content: { text: 'Decí algo.' } },
    { format: 'voice', content: { text: 'Callada.', speak: false } },
    { format: 'voice', content: { text: 'Se ve así.', speakText: 'Se díce así.' } },
    { format: 'dead_drop', content: { machine: true, speakText: '¿Creés que le podés mentir a una IA?' } },
    { format: 'dead_drop', content: { speakText: 'Esta no.' } },
    { format: 'choice', content: { text: 'Tampoco.' } },
  ]), ['Decí algo.', 'Se díce así.', '¿Creés que le podés mentir a una IA?']);
});

test('presupuesto de mentiras: una en tres', () => {
  assert.deepEqual(detectorBudget(3, 1, []), { remainingLies: 1, remainingItems: 3, mustLie: false, mustTell: false });
  assert.deepEqual(detectorBudget(3, 1, ['truth', 'truth']), { remainingLies: 1, remainingItems: 1, mustLie: true, mustTell: false });
  assert.deepEqual(detectorBudget(3, 1, ['lie']), { remainingLies: 0, remainingItems: 2, mustLie: false, mustTell: true });
});

test('la máquina suma o resta tickets, nunca deja negativo', () => {
  assert.equal(applyDetector(100, { tickets: 150 } as any), 250);
  assert.equal(applyDetector(20, { tickets: -50 } as any), 0);
  assert.equal(applyDetector(20, null), 20);
  assert.deepEqual(detectorConfig({ lies: 2, winTickets: '100', loseTickets: -3 }), { lies: 2, winTickets: 100, loseTickets: 50 });
  assert.equal(detectorConfig(null), null);
});

// ---------- Link de grupo ----------
import { cleanNickname, guestPhone, isGuestPhone, joinConfig } from './drops-game.ts';

test('link de grupo: configuración, apodo y teléfono inventado', () => {
  assert.deepEqual(joinConfig({ code: 'Mentime', max: 30 }), { code: 'mentime', open: true, max: 30 });
  assert.deepEqual(joinConfig({ code: 'mentime', open: false }), { code: 'mentime', open: false, max: 50 });
  assert.equal(joinConfig({ code: 'a b' }), null);
  assert.equal(joinConfig(null), null);
  assert.equal(cleanNickname('  Juan   Cruz \n'), 'Juan Cruz');
  assert.equal(cleanNickname('x'), null);
  assert.equal(cleanNickname('a'.repeat(40))?.length, 20);
  const p = guestPhone(() => 0.5);
  assert.equal(p, '+99955555555555');
  assert.match(p, /^\+[1-9][0-9]{7,14}$/, 'pasa la regla de teléfonos de la base');
  assert.ok(isGuestPhone(p));
  assert.ok(!isGuestPhone('+5491155550000'));
});

// ---------- Detalle fino de cada respuesta ----------
import { cleanMeta } from './drops-game.ts';

test('el detalle fino se guarda dentro de la observación, saneado', () => {
  const o = observationOf('rafaga_emoji', {}, { rafaga_choices: ['A', 'B'], meta: { item_latency_ms: [420, 2800] } });
  assert.deepEqual((o.value as any).meta, { item_latency_ms: [420, 2800] });
  assert.deepEqual((o.value as any).choices, ['A', 'B']);
  assert.deepEqual(cleanMeta('{"bet":30}'), { bet: 30 });
  assert.equal(cleanMeta('no es json'), null);
  assert.equal(cleanMeta([1, 2]), null);
  assert.equal(cleanMeta({}), null);
  assert.equal(cleanMeta({ x: 'a'.repeat(5000) }), null);
  assert.equal((observationOf('choice', { options: ['Sí'] }, { choice_index: 0 }).value as any).meta, undefined);
});

// ---------- Mayor o menor: doble o nada y multiplicador ----------
import { firstCardDraw, hiloLadder, hiloMode } from './drops-game.ts';

const t = (position: number, value: number) => ({ position, reward_currency: 'tickets', reward_value: value, reward_granted: true, trap_correct: null, penalty: 0 });

test('doble o nada duplica o borra lo que llevabas hasta ahí, y lo de después suma normal', () => {
  const answers = [t(0, 20), t(1, 30), t(2, 0), t(3, 20)];
  assert.equal(computeClaim(answers as any, 1, [{ position: 2, won: true }]).tickets, 120);
  assert.equal(computeClaim(answers as any, 1, [{ position: 2, won: false }]).tickets, 20);
  assert.equal(computeClaim(answers as any, 1.5, [{ position: 2, won: true }]).tickets, 180);
  assert.equal(computeClaim(answers as any, 1, [{ position: 9, won: true }]).tickets, 140);
  assert.equal(computeClaim(answers as any, 1).tickets, 70);
});

test('cada modo de mano tiene su escalera y su primera carta', () => {
  assert.equal(hiloMode({ mode: 'double' }), 'double');
  assert.equal(hiloMode({ mode: 'raro' }), 'ladder');
  assert.deepEqual(hiloLadder({ mode: 'double', ladder: [5] }), [2]);
  assert.deepEqual(hiloLadder({ mode: 'multiplier', ladder: [1.5, 2] }), [1.5]);
  assert.deepEqual(hiloLadder({ ladder: [1.5, 2, 3] }), [1.5, 2, 3]);
  assert.deepEqual(hiloLadder({ mode: 'multiplier' }), [1.5]);
  assert.equal(firstCardDraw({ firstCard: [6, 9] }, () => 0)(), 6);
  assert.equal(firstCardDraw({ firstCard: [6, 9] }, () => 0.999)(), 9);
  assert.equal(firstCardDraw({}, () => 0.999)(), 13);
  const h = hiloStep(null, 'start', [2], () => 3, undefined, () => 8);
  assert.deepEqual(h.cards, [8]);
  assert.equal(hiloStep(h, 'higher', [2], () => 10).multiplier, 2);
  assert.equal(hiloStep(h, 'higher', [2], () => 2).status, 'busted');
  assert.equal(hiloStep(h, 'stand', [2]).multiplier, 1);
});

// ---------- Origen del link de grupo ----------
import { cleanSource, refSource } from './drops-game.ts';

test('origen del link: se limpia y el reenvío no expone al jugador', () => {
  assert.equal(cleanSource(' Grupo 1 '), 'grupo-1');
  assert.equal(cleanSource('juan.perez@mail'), 'juanperezmail');
  assert.equal(cleanSource(''), null);
  assert.equal(cleanSource(null), null);
  assert.equal(cleanSource('x'.repeat(60))?.length, 40);
  assert.equal(refSource('6b69c8ff-3173-416e-ab9f-afd8014815d6'), 'r-6b69c8ff');
});

// ---------- Carta de voz contestada por escrito ----------
import { cleanTypedAnswer } from './drops-game.ts';

test('respuesta escrita en una carta de voz', () => {
  assert.equal(cleanTypedAnswer('  Messi   y\n Milei '), 'Messi y Milei');
  assert.equal(cleanTypedAnswer('   '), null);
  assert.equal(cleanTypedAnswer(undefined), null);
  assert.equal(cleanTypedAnswer('a'.repeat(900))?.length, 500);
});

// ---------- Mano a favor ----------
import { winningDraw } from './drops-game.ts';

test('mano a favor: la carta siempre le da la razón', () => {
  for (const r of [0, 0.3, 0.999]) {
    assert.ok(winningDraw(8, 'higher', () => r)() >= 8);
    assert.ok(winningDraw(8, 'lower', () => r)() <= 8);
    assert.ok(winningDraw(13, 'higher', () => r)() === 13);
  }
  const h = hiloStep(null, 'start', [2], () => 1, undefined, () => 7);
  assert.equal(hiloStep(h, 'lower', [2], winningDraw(7, 'lower', () => 0.5)).status, 'stood');
  assert.equal(hiloStep(h, 'higher', [2], winningDraw(7, 'higher', () => 0.5)).multiplier, 2);
});

test('Drops con edad mínima: sin edad o menores no entran; sin mínimo entra cualquiera', () => {
  assert.equal(ageAllowed(undefined, null), true);
  assert.equal(ageAllowed(undefined, 16), true);
  assert.equal(ageAllowed(18, 18), true);
  assert.equal(ageAllowed(18, 17), false);
  assert.equal(ageAllowed(18, null), false);
  assert.equal(ageAllowed('18', 25), true);
});

import { clubShares, marketBet, marketOutcomes, marketPayout, settleMarket } from './drops-game.ts';

test('predicción: las opciones salen de la carta de referencia y todas pagan lo mismo', () => {
  assert.deepEqual(marketOutcomes({ prices: [38, 62] }, ['Sí', 'No']), [{ label: 'Sí' }, { label: 'No' }]);
  assert.equal(marketPayout({ payout: 80 }), 80);
  assert.equal(marketPayout({}), 50);
  assert.equal(marketPayout({ payout: 0 }), 50);
});

test('predicción: guarda la opción elegida y rechaza opciones inválidas (el monto no lo manda el teléfono)', () => {
  const content = { outcomes: [{ label: 'Sí' }, { label: 'No' }] };
  assert.deepEqual(marketBet(content, { outcome_index: 0 }), { outcome_index: 0, outcome: 'Sí' });
  assert.equal(marketBet(content, { outcome_index: 2 }), null);
  assert.equal(marketBet(content, {}), null);
});

test('predicción: el club mezcla reales con simulados; sin simulados, solo reales', () => {
  assert.deepEqual(clubShares([0, 0], [40, 60], 100), [40, 60]);
  assert.deepEqual(clubShares([10, 0], [40, 60], 0), [100, 0]);
  assert.deepEqual(clubShares([100, 0], [40, 60], 100), [70, 30]);
});

test('predicción: acertar suma el premio; errar no suma ni resta', () => {
  assert.deepEqual(settleMarket({ outcome_index: 0 }, [55, 45], 50), { winner: 0, won: true, payout: 50, net: 50 });
  assert.deepEqual(settleMarket({ outcome_index: 1 }, [55, 45], 50), { winner: 0, won: false, payout: 0, net: 0 });
});

import { claimPrefill, newClaimCode, parseClaimCode, webChannel, webClaimText, whatsappUrl, cleanReferral, pitchText, whatsappChannel, shareText, shareUrl, referralText } from './drops-game.ts';

test('reclamo web: el código del mensaje armado se lee aunque lo editen un poco', () => {
  const code = newClaimCode(() => 0.5);
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(parseClaimCode(claimPrefill('K7Q2XM')), 'K7Q2XM');
  assert.equal(parseClaimCode('hola quiero mis tickets # k7q2xm gracias'), 'K7Q2XM');
  assert.equal(parseClaimCode('hola'), null);
  assert.equal(parseClaimCode('#K7Q2XMZ'), null);
  assert.equal(parseClaimCode('#K0Q2XM'), null, 'sin ceros ni O');
});

test('reclamo web: link de WhatsApp con el mensaje armado; invitaciones y canal limpios', () => {
  assert.equal(whatsappUrl('+54 9 11 3189-7653', 'hola #A'), 'https://wa.me/5491131897653?text=hola%20%23A');
  assert.equal(cleanReferral(' AB12CD '), 'ab12cd');
  assert.equal(cleanReferral('ab-12'), null);
  assert.equal(webChannel('ig-tribu-01'), 'ads:ig-tribu-01');
  assert.equal(webChannel(null), 'web');
});

test('reclamo web: el bot dice tickets, premio, fecha, 100 tickets = 1 chance, aviso al ganador y link para invitar', () => {
  const prize = { title: 'LOLLAPALOOZA', lines: ['3 DAY PASS'], drawDate: '10-12-26', ticketsPerChance: 100 };
  const t = webClaimText({ status: 'credited', nickname: 'Juli', tickets: 520, prize, inviteUrl: 'https://drops.brutal.lat/jugar?r=ab12cd', referralTickets: 100 });
  assert.match(t, /Listo, Juli\. Tus tickets están a tu nombre\./);
  assert.match(t, /Tenés 520 Golden Tickets 🎟 \(5 chances\)/);
  assert.match(t, /Premio: 3 DAY PASS para LOLLAPALOOZA\. Sorteo el 10-12-26\./);
  assert.match(t, /100 tickets = 1 chance\. Al ganador le avisamos por acá, por WhatsApp\./);
  assert.match(t, /\+100 tickets\./);
  assert.match(t, /Reenviá el mensaje de abajo/);
  assert.match(t, /https:\/\/drops\.brutal\.lat\/compartir\?r=ab12cd/);
  assert.match(t, /BAJA/);
  assert.match(webClaimText({ status: 'used_by_other' }), /otro número/);
  assert.match(webClaimText({ status: 'credited', nickname: null, tickets: 40, prize: null, inviteUrl: 'x', referralTickets: 100 }), /Tenés 40 Golden Tickets 🎟\./);
});

test('bot: JUGAR explica rápido el juego, el premio y manda el link; JUGAR identifica el anuncio', () => {
  const prize = { title: 'LOLLAPALOOZA', lines: ['3 DAY PASS'], drawDate: '10-12-26', ticketsPerChance: 100 };
  const t = pitchText({ prize, link: 'https://drops.brutal.lat/a/x', ready: false });
  assert.match(t, /preguntas random, caos y dilemas/);
  assert.match(t, /100 tickets = 1 chance en el sorteo de 3 DAY PASS para LOLLAPALOOZA \(sorteo el 10-12-26\)/);
  assert.match(t, /tres datos/);
  assert.match(t, /https:\/\/drops\.brutal\.lat\/a\/x/);
  assert.match(pitchText({ prize, link: 'L', ready: true }), /Tu Drop te está esperando/);
  assert.equal(whatsappChannel('JUGAR'), 'ads:whatsapp-jugar');
  assert.equal(whatsappChannel(' jugar! '), 'ads:whatsapp-jugar');
  assert.equal(whatsappChannel('Hola, quiero jugar'), 'whatsapp');
});

test('mensaje para reenviar: primera persona, premio y link personal', () => {
  const t = shareText({ prize: { title: 'LOLLAPALOOZA', lines: ['3 ENTRADAS DE 1 DÍA'], drawDate: '10-12-26', ticketsPerChance: 100 }, inviteUrl: 'https://drops.brutal.lat/jugar?r=ab12cd' });
  assert.match(t, /entradas para Lollapalooza/);
  assert.match(t, /https:\/\/drops\.brutal\.lat\/jugar\?r=ab12cd$/);
  assert.equal(shareUrl('https://drops.brutal.lat/jugar?r=ab12cd'), 'https://drops.brutal.lat/compartir?r=ab12cd');
});

test('aviso al que invitó: total, chances y cuánto falta', () => {
  const t = referralText({ friend: 'Mati', tickets: 100, total: 675, perChance: 100 });
  assert.match(t, /Mati jugó/);
  assert.match(t, /675 tickets \(6 chances\)/);
  assert.match(t, /Otro amigo y sumás una chance más/);
  assert.match(referralText({ friend: null, tickets: 100, total: 610, perChance: 100 }), /Otro amigo/);
  assert.match(referralText({ friend: null, tickets: 50, total: 610, perChance: 100 }), /Te faltan 90/);
  assert.match(referralText({ friend: null, tickets: 100 }), /RANKING/);
});

// ---------- Escenas (Drop 03) ----------
import { sceneCost, sceneItems, sceneTickets } from './drops-game.ts';

test('escena: paga lo de la carta y descuenta solo montos permitidos', () => {
  const veto = { costs: [0, 10, 25, 50] };
  assert.equal(sceneTickets(0, veto, { cost: 25 }), -25);
  assert.equal(sceneTickets(0, veto, { cost: 0 }), 0);
  assert.equal(sceneTickets(20, {}, {}), 20);
  assert.equal(sceneTickets(50, {}, null), 50);
  assert.throws(() => sceneTickets(0, veto, { cost: 30 }));
  assert.throws(() => sceneTickets(0, veto, { cost: -10 }));
  assert.throws(() => sceneTickets(20, {}, { cost: 10 }), 'sin costs en la carta no se puede poner nada');
  assert.equal(sceneCost({ costs: [10, 25, 50] }, '10'), 10);
});

test('escena: un menor recibe solo tickets, nunca plata', () => {
  const r = resolveReward({ cash: 0, tickets: 20, minor: null }, true);
  assert.equal(r.cash, 0);
  assert.equal(sceneTickets(r.tickets, {}, {}), 20);
});

test('escena: el total del Drop 03 cierra con lo que muestra el teléfono', () => {
  const base = [50, 20, 20, 20, 20, 20, 20, 20, 0, 0, 20, 20, 20, 20, 20, 30];
  const costs: Record<number, number> = { 8: 25, 9: 10 };
  const answers = base.map((b, i) => ({
    position: i, reward_currency: 'tickets', reward_value: sceneTickets(b, costs[i] != null ? { costs: [0, 10, 25, 50] } : {}, { cost: costs[i] ?? 0 }),
    reward_granted: true, trap_correct: null, penalty: 0,
  }));
  assert.deepEqual(computeClaim(answers, 1), { usd: 0, tickets: 320 - 25 - 10 });
});

test('escena: observación con ítems se lee como ráfaga; con número, como escala', () => {
  const o = observationOf('scene', { scene: 3 }, { scene: { answer: 'x', items: [{ item: 'Netflix de tu ex', respuesta: 'Gratis', ms: 900, lado: 'izquierda' }, { item: 'Fotos', respuesta: 'Paso factura', ms: 1200 }] } });
  assert.deepEqual(o.value.choices, ['Gratis', 'Paso factura']);
  assert.equal(o.text, null);
  const s = observationOf('scene', { scene: 10 }, { scene: { answer: '40 %', data: { value: 40, apuesta: 25 }, cost: 25 } });
  assert.equal(s.kind, 'scale');
  assert.equal(s.number, 40);
  assert.equal(s.value.cost, 25);
  const c = observationOf('scene', { scene: 2 }, { scene: { answer: 'Gelatina', data: { canal: 'gelatina' } } });
  assert.equal(c.text, 'Gelatina');
  assert.equal(sceneItems('nada').length, 0);
});

import { isCrawler } from './drops-game.ts';
test('vista previa de links: robots fuera, gente adentro', () => {
  for (const ua of [
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    'WhatsApp/2.23.20.0 A',
    'Twitterbot/1.0',
    'TelegramBot (like TwitterBot)',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0 Safari/537.36',
    '',
  ]) assert.equal(isCrawler(ua), true, ua);
  for (const ua of [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 457.0.0.34.70',
    'Mozilla/5.0 (Linux; Android 16; SM-A165M Build/BP4A.251205.006; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/500.0;]',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36',
  ]) assert.equal(isCrawler(ua), false, ua);
});

import { ageGate, inlineOnboarding, profileNeed, profileUpdate } from './drops-game.ts';
test('onboarding intercalado: qué falta, edad mínima y datos válidos', () => {
  const cfg = { minAge: 18, onboarding: { mode: 'inline' } };
  assert.equal(inlineOnboarding(cfg), true);
  assert.equal(inlineOnboarding({ onboarding: { mode: 'single' } }), false);
  assert.deepEqual(profileNeed({}), ['age', 'gender', 'zone']);
  assert.deepEqual(profileNeed({ birth_date: '2000-01-01', gender: 'Mujer', province: 'CABA' }), []);
  // Sin edad cargada entra (se pregunta adentro); con edad, manda la edad mínima.
  assert.equal(ageGate(cfg, null), true);
  assert.equal(ageGate(cfg, 17), false);
  assert.equal(ageGate(cfg, 18), true);
  assert.equal(ageGate({ minAge: 18 }, null), false);
  const now = new Date('2026-12-02T12:00:00Z');
  assert.deepEqual(profileUpdate('age', 22, 18, now), { birth_date: '2004-12-02' });
  assert.equal(profileUpdate('age', 17, 18, now), null);
  assert.equal(profileUpdate('age', 36, 18, now), null);
  assert.deepEqual(profileUpdate('gender', 'No binario'), { gender: 'No binario' });
  assert.equal(profileUpdate('gender', 'otro'), null);
  assert.deepEqual(profileUpdate('zone', 'GBA Sur'), { province: 'GBA Sur', city: null });
  assert.equal(profileUpdate('zone', 'Marte'), null);
  assert.equal(profileUpdate('nickname', 'x'), null);
});

import { cleanDropSlug, pickDrop, sceneBonus } from './drops-game.ts';
const quiz = { scene: 5, bonus: { type: 'quiz', each: 10, key: { 'A.': 'Real', 'B.': 'Real', 'C.': 'Fake' } } };
const target = { scene: 9, bonus: { type: 'target', target: 63, tiers: [{ within: 5, tickets: 30 }, { within: 10, tickets: 15 }] } };

test('escena con quiz: paga por acierto, y repetir o inventar ítems no suma', () => {
  const it = (item: string, respuesta: string) => ({ item, respuesta });
  assert.equal(sceneTickets(10, quiz, { items: [it('A.', 'Real'), it('B.', 'Fake'), it('C.', 'Fake')] }), 30);
  assert.equal(sceneBonus(quiz, { items: [it('A.', 'Real'), it('A.', 'Real'), it('Z.', 'Real')] }), 10);
  assert.equal(sceneBonus(quiz, { items: 'nada' as any }), 0);
  assert.equal(sceneBonus(quiz, null), 0);
  assert.equal(sceneBonus({}, { items: [it('A.', 'Real')] }), 0, 'sin bonus en la carta no hay extra');
});

test('escena de puntería: paga según la distancia; un valor roto o un premio mandado por el teléfono no suman', () => {
  const at = (value: any) => sceneBonus(target, { data: { value } });
  assert.deepEqual([63, 58, 68, 57, 53, 73, 52, 74, 0].map(at), [30, 30, 30, 15, 15, 15, 0, 0, 0]);
  for (const bad of ['63', null, NaN, Infinity, undefined]) assert.equal(at(bad), 0);
  assert.equal(sceneBonus(target, { data: { value: 0, bonus: 999, tickets: 999 } } as any), 0);
});

test('escena con extra: un menor recibe solo tickets, nunca plata', () => {
  const r = resolveReward({ cash: 0, tickets: sceneTickets(10, target, { data: { value: 63 } }), minor: null }, true);
  assert.deepEqual(r, { cash: 0, tickets: 40 });
});

test('escena de ordenar: queda como ranking con el orden completo', () => {
  const o = observationOf('scene', { scene: 4 }, { scene: { answer: 'x', data: { order: ['Bici', 'Moto', 'Auto'] } } });
  assert.equal(o.kind, 'ranking');
  assert.deepEqual(o.value.order, ['Bici', 'Moto', 'Auto']);
  assert.equal(o.text, 'Bici > Moto > Auto');
});

test('varios Drops en juego: el link elige; sin link, el último publicado que no terminó', () => {
  assert.equal(cleanDropSlug(' En-Camino '), 'en-camino');
  for (const bad of ['', 'a', '../x', 'en camino', null]) assert.equal(cleanDropSlug(bad), null);
  const live = [{ id: 'nuevo' }, { id: 'viejo' }];
  assert.equal(pickDrop(live, [])?.id, 'nuevo');
  assert.equal(pickDrop(live, ['nuevo'])?.id, 'viejo');
  assert.equal(pickDrop(live, ['nuevo', 'viejo'])?.id, 'nuevo');
  assert.equal(pickDrop([], []), null);
  assert.equal(shareUrl('https://drops.brutal.lat/jugar?drop=en-camino&r=abc123'), 'https://drops.brutal.lat/compartir?drop=en-camino&r=abc123');
  assert.equal(shareUrl('https://drops.brutal.lat/jugar?r=abc123'), 'https://drops.brutal.lat/compartir?r=abc123');
});

import { directEntry } from './drops-game.ts';
test('entrada directa: solo experiencias sin placa y con el perfil intercalado', () => {
  const cfg = { experience: { src: '/x/en-camino/index.html' }, onboarding: { mode: 'inline' }, splash: { mode: 'none' } };
  assert.equal(directEntry(cfg), true);
  assert.equal(directEntry({ ...cfg, splash: { mode: 'image' } }), false);
  assert.equal(directEntry({ ...cfg, onboarding: { mode: 'single' } }), false);
  assert.equal(directEntry({ ...cfg, experience: undefined }), false);
  assert.equal(directEntry(null), false);
});

import { orderForVersion } from './drops-game.ts';
test('orden por versión: quien ya había empezado termina con el orden de antes', () => {
  const cards = ['frena', 'tapa', 'gente'].map((label) => ({ questions: { label } }));
  const cfg = { previousOrders: [{ through: 3, cards: ['tapa', 'gente', 'frena'] }, { through: 1, cards: ['gente', 'tapa', 'frena'] }] };
  const labels = (v: number, c: any = cfg) => orderForVersion(cards, c, v).map((x) => x.questions.label);
  assert.deepEqual(labels(4), ['frena', 'tapa', 'gente']);
  assert.deepEqual(labels(3), ['tapa', 'gente', 'frena']);
  assert.deepEqual(labels(2), ['tapa', 'gente', 'frena']);
  assert.deepEqual(labels(1), ['gente', 'tapa', 'frena']);
  assert.deepEqual(labels(1, null), ['frena', 'tapa', 'gente']);
  // Si cambió qué cartas hay, el orden guardado no se aplica.
  assert.deepEqual(labels(1, { previousOrders: [{ through: 1, cards: ['tapa', 'frena'] }] }), ['frena', 'tapa', 'gente']);
});
