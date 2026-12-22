-- DROP 04 · ¿HASTA DÓNDE LLEGA TU FUTURO? (horizonte, renuncia o resignación)
-- Fuente: prototipo de Nacho (artifact Gjv8AQbCz9pgPvUtUjFwtJ, 17 Dic 2026).
--
-- Mismo formato que el Drop 03: la experiencia corre entera en apps/drops/public/x/futuro/ y manda una respuesta por
-- carta (formato 'scene'). La carta 8 (Argentina 2046) solo la ve quien no quiere hijos; al resto se le anota
-- "No aplica" para que las escenas sigan en orden. La 15 no se ve: es el personaje que calcula el teléfono, y el bot
-- lo manda como imagen al reclamar (config.profileImage; los textos válidos están en apps/api/lib/drop04.ts).
--
-- Tickets: los pone el servidor. 10 por carta, 30 los sellos (tres sellos), 50 por terminar. Total: 210, igual para todos.
-- El +100 por acertar el pronóstico de la carta 9 se resuelve al cierre (pendiente, como la apuesta del Drop 03).
--
-- Onboarding intercalado: edad (antes del crédito), zona ("¿de dónde sos?", antes de la carta de amigos) y género
-- (antes de la llave), solo si al perfil le faltan. Sorteo el 20-01-27 (Nacho, 22 Dic 2026). Premio: por ahora el del Drop 03,
-- falta que Nacho lo defina.
-- Queda en borrador: se publica desde el panel (Experimentos → Publicar), que cierra solo el Drop anterior.
-- Idempotente (cartas por etiqueta, Drop por slug).

begin;

create temp table d04_cards on commit drop as
select * from jsonb_to_recordset($cards$
[
  {"pos": 0,  "label": "d04-01-agenda",    "tickets": 10, "tags": ["nucleo", "horizonte"],          "content": {"scene": 1,  "text": "¿Qué es lo más lejos que tenés agendado? (con fecha)", "options": ["Nada más allá de esta semana", "Algo este mes", "Algo en unos meses", "Algo el año que viene", "Algo de dentro de dos años en adelante"]}},
  {"pos": 1,  "label": "d04-02-factura",   "tickets": 10, "tags": ["relleno"],                      "content": {"scene": 2,  "text": "Te llega la factura de luz como si tuvieras una fábrica en el cuarto: ¿qué cortás primero?", "options": ["El aire", "Las salidas", "Las suscripciones", "El delivery", "Nada"]}},
  {"pos": 2,  "label": "d04-03-combo",     "tickets": 30, "tags": ["nucleo", "renuncia"],           "content": {"scene": 3,  "text": "El combo que te vendieron de chico (casa propia, hijos, laburo estable): ¿en qué andás?", "options": ["Lo quiero, pero todavía no estoy para eso", "Lo quiero, pero Argentina no me tira un centro", "No lo quiero, ando bien así", "Ya lo tengo o estoy en eso"], "sceneItems": [{"item": "Vos · Casa propia", "options": ["Lo quiero, pero todavía no estoy para eso", "Lo quiero, pero Argentina no me tira un centro", "No lo quiero, ando bien así", "Ya lo tengo o estoy en eso"]}, {"item": "Vos · Hijos", "options": ["Lo quiero, pero todavía no estoy para eso", "Lo quiero, pero Argentina no me tira un centro", "No lo quiero, ando bien así", "Ya lo tengo o estoy en eso"]}, {"item": "Vos · Laburo estable", "options": ["Lo quiero, pero todavía no estoy para eso", "Lo quiero, pero Argentina no me tira un centro", "No lo quiero, ando bien así", "Ya lo tengo o estoy en eso"]}]}},
  {"pos": 3,  "label": "d04-04-colchon",   "tickets": 10, "tags": ["corte", "colchon"],             "content": {"scene": 4,  "text": "Te echan mañana: ¿hasta cuándo te dura la plata?", "options": ["Ni a fin de mes", "1 mes", "3 meses", "6 meses", "1 año", "Más de un año", "Vivo con mis viejos"]}},
  {"pos": 4,  "label": "d04-05-pregunta",  "tickets": 10, "tags": ["nucleo", "autopercepcion"],     "content": {"scene": 5,  "text": "Tu futuro te contesta una sola pregunta: ¿cuál?", "options": ["¿El depto lo pago yo o lo heredo?", "¿Me arrepentí de no tener hijos?", "¿Cuándo dejo de vivir en modo supervivencia?"]}},
  {"pos": 5,  "label": "d04-06-credito",   "tickets": 10, "tags": ["nucleo", "horizonte", "renuncia"], "content": {"scene": 6,  "text": "Te aprueban un crédito para tu depto a 25 años, cuota igual a un alquiler: ¿firmás?", "options": ["Firmo con sangre", "Firmo temblando", "No, en 25 años este país es otro planeta", "No, no me ato a nada"]}},
  {"pos": 6,  "label": "d04-07-amigos",    "tickets": 10, "tags": ["relleno"],                      "content": {"scene": 7,  "text": "Cumpleaños no vale: ¿cuándo viste a tus amigos en persona?", "options": ["Esta semana", "Este mes", "Hace más de un mes", "No me acuerdo", "Mis amigos son el grupo de WhatsApp"]}},
  {"pos": 7,  "label": "d04-08-2046",      "tickets": 10, "tags": ["nucleo", "renuncia", "condicional"], "content": {"scene": 8,  "text": "Argentina 2046, arreglada: ¿ahí sí tenés hijos? (solo a quien no quiere hijos)", "options": ["Ahí sí", "Lo pienso", "Igual no", "No aplica"]}},
  {"pos": 8,  "label": "d04-09-de-cada-10","tickets": 10, "tags": ["percepcion", "prediccion"],      "content": {"scene": 9,  "text": "De cada 10 personas de tu edad, ¿cuántas van a tener hijos?", "min": 0, "max": 10}},
  {"pos": 9,  "label": "d04-10-viejos",    "tickets": 10, "tags": ["nucleo", "horizonte"],          "content": {"scene": 10, "text": "A tu edad, ¿tus viejos ya tenían casa propia, hijos y laburo estable?", "sceneItems": [{"item": "Tus viejos · Casa propia", "options": ["Sí", "No", "Ni idea"]}, {"item": "Tus viejos · Hijos", "options": ["Sí", "No", "Ni idea"]}, {"item": "Tus viejos · Laburo estable", "options": ["Sí", "No", "Ni idea"]}]}},
  {"pos": 10, "label": "d04-11-diario",    "tickets": 10, "tags": ["nucleo", "confianza"],          "content": {"scene": 11, "text": "Dentro de un año, ¿qué tapa sale?", "options": ["Mejor que hoy", "Igual", "Peor", "Irreconocible", "Ni idea, es Argentina"]}},
  {"pos": 11, "label": "d04-12-llave",     "tickets": 10, "tags": ["corte", "politica"],            "content": {"scene": 12, "text": "¿Quién te puede destrabar el futuro?", "options": ["Un gobierno", "El mercado, si lo dejan", "Mi familia", "Yo, solo", "Nadie"]}},
  {"pos": 12, "label": "d04-13-tres",      "tickets": 10, "tags": ["corte", "politica", "rafaga"],  "content": {"scene": 13, "text": "Tres rápidas: casa, jubilación y quién le debe a quién (ubicación política sin etiquetas)", "sceneItems": [{"item": "Para que tu generación tenga casa…", "options": ["Que el Estado dé créditos baratos", "Que el mercado baje los precios solo", "Prefiero no decir"]}, {"item": "Tu jubilación…", "options": ["Que la garantice el Estado", "Me la armo yo", "Prefiero no decir"]}, {"item": "¿Quién le debe a quién?", "options": ["El país me debe a mí", "Yo le debo al país", "Nadie le debe nada a nadie", "Prefiero no decir"]}]}},
  {"pos": 13, "label": "d04-14-rafaga",    "tickets": 10, "tags": ["nucleo", "horizonte", "rafaga"], "content": {"scene": 14, "text": "Ráfaga: cuatro pares, cuatro segundos cada uno (largo o corto plazo)", "sceneItems": [{"item": "Gastar / Ahorrar", "options": ["Gastar", "Ahorrar"]}, {"item": "Plan / Improviso", "options": ["Plan", "Improviso"]}, {"item": "Perrito / Bebé", "options": ["Perrito", "Bebé"]}, {"item": "Para siempre / Por ahora", "options": ["Para siempre", "Por ahora"]}]}},
  {"pos": 14, "label": "d04-15-perfil",    "tickets": 50, "tags": ["resultado"],                    "content": {"scene": 15, "text": "Personaje (lo calcula el teléfono; lo manda el bot como imagen)", "options": ["El arquitecto sin terreno", "El rebelde con agenda", "El atajador de penales", "El viernes eterno", "El adulto del grupo"]}}
]
$cards$::jsonb) as x(pos int, label text, tickets int, tags text[], content jsonb);

insert into drops.questions (format, label, content, card_type, timer_s, status, tags, reward_cash_usd, reward_tickets)
select 'scene', c.label, c.content, 'culture', null, 'active', array['futuro', 'drop-04'] || c.tags, 0, c.tickets
from d04_cards c
where not exists (select 1 from drops.questions q where q.label = c.label);

update drops.questions q
set content = c.content, format = 'scene', card_type = 'culture', timer_s = null, reward_cash_usd = 0, reward_tickets = c.tickets,
    status = 'active', tags = array['futuro', 'drop-04'] || c.tags
from d04_cards c
where q.label = c.label;

-- ---------- El Drop (borrador, solo mayores de 18, mismo premio y temporada que el Drop 03) ----------
insert into drops.drops (slug, name, status, season_id, config)
select 'futuro', '¿HASTA DÓNDE LLEGA TU FUTURO?', 'draft', (select id from economy.seasons where status = 'active'),
  jsonb_build_object(
    'minAge', 18,
    'timeoutMessage', 'Brutal eligió por vos.',
    'multiplierCheckpoints', '{}'::jsonb,
    'experience', jsonb_build_object('src', '/x/futuro/index.html'),
    'onboarding', jsonb_build_object('mode', 'inline', 'before', jsonb_build_object('age', 6, 'zone', 7, 'gender', 12)),
    'profileImage', jsonb_build_object('label', 'd04-15-perfil'),
    'join', jsonb_build_object('code', 'futuro', 'open', false, 'max', 500),
    'splash', coalesce(
      (select config->'splash' from drops.drops where slug = 'dia-de-diciembre') || jsonb_build_object('staticLines', jsonb_build_array('> DROP 04', '> ¿Hasta dónde llega tu futuro?', '> 14 cartas · 3 minutos')),
      jsonb_build_object('mode', 'none', 'buttonText', 'ENTRO', 'staticLines', jsonb_build_array('> DROP 04', '> ¿Hasta dónde llega tu futuro?'), 'typewriterLines', jsonb_build_array())),
    'reveal', jsonb_build_object(
      'label', '¿Hasta dónde llega tu futuro?', 'title', '', 'description', '', 'archetypes', jsonb_build_array(),
      'claimNote', 'Tu personaje te llega por WhatsApp cuando reclamás.',
      'prize', coalesce((select config->'reveal'->'prize' from drops.drops where slug = 'dia-de-diciembre'),
        jsonb_build_object('title', 'LOLLAPALOOZA', 'lines', jsonb_build_array('3 ENTRADAS DE 1 DÍA'), 'ticketsPerChance', 100))
        || jsonb_build_object('drawDate', '20-01-27')))
  )
on conflict (slug) do update set name = excluded.name, config = excluded.config, season_id = excluded.season_id;

delete from drops.drop_questions dq using drops.drops d where dq.drop_id = d.id and d.slug = 'futuro';
insert into drops.drop_questions (drop_id, question_id, position, enabled)
select d.id, q.id, c.pos, true
from d04_cards c
join drops.questions q on q.label = c.label
join drops.drops d on d.slug = 'futuro';

commit;
