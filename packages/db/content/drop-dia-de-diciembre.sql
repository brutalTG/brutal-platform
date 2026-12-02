-- DROP 03 · UN DÍA DE DICIEMBRE (streaming, tolerancia y proyección)
-- Fuente: prototipo aprobado por Nacho (artifact XhUzbDxi3HYX8azVVVeCjb, 2 Dic 2026) y claude/BRUTAL_DROP_003_UN_DIA_DE_DICIEMBRE.md.
--
-- Es un Drop de un solo bloque: la experiencia corre entera en apps/drops/public/x/dia-de-diciembre/ y manda una
-- respuesta por escena. Cada escena es una carta (formato 'scene') para que los resultados se lean por escena en el panel
-- y no se mezclen con los de otros Drops (cada Drop tiene sus propias cartas y sus propias partidas).
--
-- Tickets: los pone el servidor. La escena 1 paga 50 (30 de la portada + 20), la 3 paga 20 (4 ítems de 5), la 16 paga 30
-- (3 ítems de 10) y el resto 20. La 9 (vetar al invitado) y la 10 (apostar) no pagan y descuentan lo que el jugador puso,
-- solo montos de content.costs. Total máximo: 320 − veto − apuesta. La apuesta se resuelve al cierre del Drop (pendiente).
--
-- Mismo premio, misma fecha de sorteo y misma temporada que "Tu tribu". Onboarding intercalado: edad, zona y género se
-- preguntan dentro del Drop (antes de las escenas 3, 7 y 11), sin pantalla previa.
-- Queda en borrador: se publica desde el panel (Experimentos → Publicar), que cierra solo el Drop anterior.
-- Idempotente (cartas por etiqueta, Drop por slug).

begin;

create temp table d03_cards on commit drop as
select * from jsonb_to_recordset($cards$
[
  {"pos": 0,  "label": "d03-01-familia",   "tickets": 50, "tags": ["relleno"],                  "content": {"scene": 1,  "text": "Grupo de la familia: ¿qué pregunta te hace transpirar?"}},
  {"pos": 1,  "label": "d03-02-canal",     "tickets": 20, "tags": ["corte", "canal"],           "content": {"scene": 2,  "text": "¿Qué canal de streaming ponés casi siempre?", "options": ["Luzu", "Olga", "Blender", "Gelatina", "Carajo", "Twitch"]}},
  {"pos": 2,  "label": "d03-03-favores",   "tickets": 20, "tags": ["relleno", "rafaga"],        "content": {"scene": 3,  "text": "¿Gratis o pasás factura? (4 tarjetas para deslizar; la primera es de práctica)"}},
  {"pos": 3,  "label": "d03-04-encuesta",  "tickets": 20, "tags": ["nucleo", "h1"],             "content": {"scene": 4,  "text": "¿Un canal tiene derecho a invitar al enemigo público de su propia comunidad?", "options": ["Sí, que se la banquen", "No, es traición"]}},
  {"pos": 4,  "label": "d03-05-bolsillo",  "tickets": 20, "tags": ["corte", "escala"],          "content": {"scene": 5,  "text": "¿Cómo llega tu bolsillo a las fiestas? (0 = sobrado, 100 = en rojo)", "min": 0, "max": 100, "labelLeft": "Sobrado", "labelRight": "En rojo desde noviembre"}},
  {"pos": 5,  "label": "d03-06-entrevista","tickets": 20, "tags": ["relleno"],                  "content": {"scene": 6,  "text": "¿Qué mentira dijiste más en una entrevista?"}},
  {"pos": 6,  "label": "d03-07-que-ves",   "tickets": 20, "tags": ["corte", "consumo"],         "content": {"scene": 7,  "text": "¿Qué otros canales ves? (lo veo / no lo veo, por canal)"}},
  {"pos": 7,  "label": "d03-08-noticia",   "tickets": 20, "tags": ["corte", "fuente"],          "content": {"scene": 8,  "text": "Explota una noticia: ¿dónde te enterás primero?"}},
  {"pos": 8,  "label": "d03-09-veto",      "tickets": 0,  "tags": ["nucleo", "h1", "costo"],    "content": {"scene": 9,  "text": "Mañana viene el invitado que tu comunidad no banca. ¿Cuánto pagás para que no pise tu canal?", "costs": [0, 10, 25, 50]}},
  {"pos": 9,  "label": "d03-10-apuesta",   "tickets": 0,  "tags": ["nucleo", "h2", "apuesta"],  "content": {"scene": 10, "text": "¿Qué porcentaje de tu comunidad pagó o apagó el stream para no verlo? (apuesta 10, 25 o 50)", "costs": [10, 25, 50], "min": 0, "max": 100}},
  {"pos": 10, "label": "d03-11-viernes",   "tickets": 20, "tags": ["nucleo", "replica-drop-02"],"content": {"scene": 11, "text": "Viernes a la noche: la cita, el famoso y la confesión"}},
  {"pos": 11, "label": "d03-12-jefe",      "tickets": 20, "tags": ["relleno"],                  "content": {"scene": 12, "text": "Viernes 22 h, te escribe tu jefe: ¿qué hacés?"}},
  {"pos": 12, "label": "d03-13-chat",      "tickets": 20, "tags": ["relleno"],                  "content": {"scene": 13, "text": "El chat de un stream es…", "options": ["La tribuna", "Terapia grupal", "Una cloaca", "Ni lo leo"]}},
  {"pos": 13, "label": "d03-14-escalera",  "tickets": 20, "tags": ["nucleo", "h3", "umbral"],   "content": {"scene": 14, "text": "¿Hasta dónde te bancás la política en tu canal? (0 = ni el primero, 4 = hasta la campaña)", "min": 0, "max": 4}},
  {"pos": 14, "label": "d03-15-burbuja",   "tickets": 20, "tags": ["nucleo", "h3"],             "content": {"scene": 15, "text": "¿Cuándo fue la última vez que algo de tu canal te hizo cambiar de opinión?", "options": ["Esta semana", "Este mes", "Este año", "Nunca"]}},
  {"pos": 15, "label": "d03-16-rafaga",    "tickets": 30, "tags": ["corte", "rafaga", "politica"], "content": {"scene": 16, "text": "Ráfaga: tres dilemas para deslizar (ubicación política sin etiquetas)"}}
]
$cards$::jsonb) as x(pos int, label text, tickets int, tags text[], content jsonb);

insert into drops.questions (format, label, content, card_type, timer_s, status, tags, reward_cash_usd, reward_tickets)
select 'scene', c.label, c.content, 'culture', null, 'active', array['dia-de-diciembre', 'drop-03'] || c.tags, 0, c.tickets
from d03_cards c
where not exists (select 1 from drops.questions q where q.label = c.label);

update drops.questions q
set content = c.content, format = 'scene', card_type = 'culture', timer_s = null, reward_cash_usd = 0, reward_tickets = c.tickets,
    status = 'active', tags = array['dia-de-diciembre', 'drop-03'] || c.tags
from d03_cards c
where q.label = c.label;

-- ---------- El Drop (borrador, solo mayores de 18, mismo premio y temporada que Tu tribu) ----------
insert into drops.drops (slug, name, status, season_id, config)
select 'dia-de-diciembre', 'UN DÍA DE DICIEMBRE', 'draft', (select id from economy.seasons where status = 'active'),
  jsonb_build_object(
    'minAge', 18,
    'timeoutMessage', 'Brutal eligió por vos.',
    'multiplierCheckpoints', '{}'::jsonb,
    'experience', jsonb_build_object('src', '/x/dia-de-diciembre/index.html'),
    'onboarding', jsonb_build_object('mode', 'inline'),
    'join', jsonb_build_object('code', 'dia-de-diciembre', 'open', false, 'max', 500),
    'splash', coalesce(
      (select config->'splash' from drops.drops where slug = 'tribu') || jsonb_build_object('staticLines', jsonb_build_array('> DROP 03', '> 16 escenas · 3 minutos y medio')),
      jsonb_build_object('mode', 'none', 'buttonText', 'ENTRO', 'staticLines', jsonb_build_array('> DROP 03'), 'typewriterLines', jsonb_build_array())),
    'reveal', jsonb_build_object(
      'label', 'Un día de diciembre', 'title', '', 'description', '', 'archetypes', jsonb_build_array(),
      'prize', coalesce((select config->'reveal'->'prize' from drops.drops where slug = 'tribu'),
        jsonb_build_object('title', 'LOLLAPALOOZA', 'lines', jsonb_build_array('3 ENTRADAS DE 1 DÍA'), 'drawDate', '10-12-26', 'ticketsPerChance', 100)))
  )
on conflict (slug) do update set name = excluded.name, config = excluded.config, season_id = excluded.season_id;

delete from drops.drop_questions dq using drops.drops d where dq.drop_id = d.id and d.slug = 'dia-de-diciembre';
insert into drops.drop_questions (drop_id, question_id, position, enabled)
select d.id, q.id, c.pos, true
from d03_cards c
join drops.questions q on q.label = c.label
join drops.drops d on d.slug = 'dia-de-diciembre';

commit;
