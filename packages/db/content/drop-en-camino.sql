-- DROP 05 · EN CAMINO (trabajar para una app: percepción, vergüenza y primera persona)
-- Fuente: prototipo de Nacho (artifact A2eLvuq42K7psEZ52HFMrz, 22 Dic 2026).
--
-- Mismo formato que los Drops 03 y 04: la experiencia corre en apps/drops/public/x/en-camino/ y manda una respuesta por
-- carta (formato 'scene'). Los textos de las opciones tienen que ser idénticos a los de esa página
-- (lo revisa apps/panel/lib/drop-en-camino-results.test.ts).
--
-- Tickets: los pone el servidor. 10 por carta y 50 más por terminar (en la 16): 210 de base. Por jugar bien
-- (content.bonus): 10 por acierto en la 5 y hasta 30 en la 9. Total: 210 a 270. Solo tickets, nunca plata.
--
-- Orden: "pos". Abre con el juego de frenar (escena 9), pedido de Nacho el 23 Dic 2026; "scene" es el número fijo de cada
-- carta en la página y no cambia. En una base donde ya se juega, el orden se cambia con drop-en-camino-orden.sql.
--
-- Sin placa de inicio: cae directo en la primera carta. Edad (antes de la 3), zona (antes de la 5) y género (antes de la 8)
-- intercalados, solo si al perfil le faltan.
-- Premio: el del Drop 04 hasta que se defina otro; si acá ya se cargó uno, volver a correr esto no lo pisa.
-- Queda en borrador y no cierra ningún otro Drop: se juega en simultáneo, cada uno con su link (/jugar?drop=en-camino).
-- Idempotente (cartas por etiqueta, Drop por slug).

begin;

create temp table d05_cards on commit drop as
select * from jsonb_to_recordset($cards$
[
  {"pos": 1, "label": "d05-01-tapa", "tickets": 10, "tags": ["nucleo", "balance-2026"], "content": {"scene": 1, "text": "Tu 2026 en una frase.", "options": ["Llegué como pude, no me rompan los huevos", "Sorprendentemente un gran año", "Gasté como si cobrara en dólares", "Lo mejor del año es que se termina"]}},
  {"pos": 2, "label": "d05-02-tu-gente", "tickets": 10, "tags": ["corte", "cercania"], "content": {"scene": 2, "text": "¿Cuántos amigos tuyos reparten o manejan para una app?", "options": ["Ninguno… que me haya contado", "Uno o dos", "Medio grupo", "Yo soy ese amigo"]}},
  {"pos": 3, "label": "d05-03-en-la-calle", "tickets": 10, "tags": ["nucleo", "percepcion"], "content": {"scene": 3, "text": "Pasa un pibe de 20 en bici con la mochila. ¿Qué se le cruza a la mayoría?", "options": ["Que la está remando", "Que no le dio para otra cosa", "Que se arma su guita, bien ahí", "Nada, ni lo ve"]}},
  {"pos": 4, "label": "d05-04-verguenza", "tickets": 10, "tags": ["nucleo", "verguenza"], "content": {"scene": 4, "text": "Si te tocara, ordená de lo que menos a lo que más vergüenza te da. (1 = la que menos vergüenza da)", "options": ["Repartir en bici", "Repartir en moto", "Manejar un auto de app", "Atender en un local de comida rápida", "Trabajar en un call center"]}},
  {"pos": 5, "label": "d05-05-real-o-fake", "tickets": 10, "tags": ["relleno"], "content": {"scene": 5, "text": "¿Real o fake?", "sceneItems": [{"item": "Al Obelisco le pusieron un forro rosa gigante.", "options": ["Real", "Fake"]}, {"item": "Existe una Iglesia Maradoniana.", "options": ["Real", "Fake"]}, {"item": "En Formosa nombraron subcomisario honorario a un perro.", "options": ["Real", "Fake"]}], "bonus": {"type": "quiz", "each": 10, "key": {"Al Obelisco le pusieron un forro rosa gigante.": "Real", "Existe una Iglesia Maradoniana.": "Real", "En Formosa nombraron subcomisario honorario a un perro.": "Fake"}}}},
  {"pos": 6, "label": "d05-06-primo", "tickets": 10, "tags": ["nucleo", "percepcion"], "content": {"scene": 6, "text": "Tu primo tiene 32 y hace seis años que reparte. ¿Qué se te cruza?", "options": ["Bien, es un laburo como cualquier otro", "Un poco de pena, la verdad", "¿Qué le pasó en el medio?", "Le pregunto cuánto saca, por las dudas"]}},
  {"pos": 7, "label": "d05-07-generacion", "tickets": 10, "tags": ["nucleo", "corte"], "content": {"scene": 7, "text": "¿Las apps le resolvieron el laburo a tu generación o se lo precarizaron?", "min": 0, "max": 100, "labelLeft": "Lo resolvieron", "labelRight": "Lo precarizaron"}},
  {"pos": 8, "label": "d05-08-ofertas", "tickets": 10, "tags": ["nucleo", "renuncia"], "content": {"scene": 8, "text": "Dos ofertas. Un local, en blanco, con horario fijo. O una app, sin jefe, ganando un poco más.", "options": ["La del local, en blanco", "La app, sin dudar"]}},
  {"pos": 0, "label": "d05-09-frena", "tickets": 10, "tags": ["relleno"], "content": {"scene": 9, "text": "Frená en el punto justo. (el punto justo es 63)", "min": 0, "max": 100, "labelLeft": "0", "labelRight": "100", "bonus": {"type": "target", "target": 63, "tiers": [{"within": 5, "tickets": 30}, {"within": 10, "tickets": 15}]}}},
  {"pos": 9, "label": "d05-10-lunes", "tickets": 10, "tags": ["nucleo", "primera-persona"], "content": {"scene": 10, "text": "Te quedás sin laburo el lunes. ¿Cuánto tardás en ponerte la mochila?", "options": ["Esa misma tarde", "Unas semanas, mientras busco algo \"en serio\"", "Ya la tengo puesta, o la tuve", "Nunca, prefiero cualquier otra cosa"]}},
  {"pos": 10, "label": "d05-11-logo", "tickets": 10, "tags": ["nucleo", "verguenza", "marcas"], "content": {"scene": 11, "text": "¿En cuál te daría más vergüenza trabajar?", "options": ["Rappi", "PedidosYa", "Uber", "DiDi", "Ser delivery de un local"]}},
  {"pos": 11, "label": "d05-12-tia", "tickets": 10, "tags": ["nucleo", "verguenza", "primera-persona"], "content": {"scene": 12, "text": "Tu tía te pregunta de qué laburás, y vos repartís. ¿Qué le decís?", "options": ["\"Reparto para una app\", y sigo comiendo", "\"Reparto, ¿algún problema?\"", "\"Trabajo en logística\"", "\"Estoy con algo independiente\"", "\"Estoy buscando\", y cambio de tema"]}},
  {"pos": 12, "label": "d05-13-que-sale-mas", "tickets": 10, "tags": ["relleno", "rafaga"], "content": {"scene": 13, "text": "¿Qué sale más?", "sceneItems": [{"item": "Un tatuaje / Renovar el pasaporte", "options": ["Un tatuaje", "Renovar el pasaporte"]}, {"item": "Un pasaje a Brasil / Una entrada para una final del fútbol argentino", "options": ["Un pasaje a Brasil", "Una entrada para una final del fútbol argentino"]}, {"item": "Un licuado en temporada / Un sushi", "options": ["Un licuado en temporada", "Un sushi"]}, {"item": "Una sesión con el psicólogo / Hacer un asado", "options": ["Una sesión con el psicólogo", "Hacer un asado"]}]}},
  {"pos": 13, "label": "d05-14-pedido", "tickets": 10, "tags": ["nucleo", "verguenza", "primera-persona"], "content": {"scene": 14, "text": "Te toca entregarle un pedido a alguien de tu colegio. ¿Qué hacés?", "options": ["Entrego como si nada", "Me bajo la visera y rezo", "Le aclaro que es temporal", "Le pido cinco estrellas, por los viejos tiempos"]}},
  {"pos": 14, "label": "d05-15-condiciones", "tickets": 10, "tags": ["nucleo", "condiciones"], "content": {"scene": 15, "text": "Ok, te subís. ¿Qué es lo único que no negociás?", "options": ["Elegir mis horarios", "Un piso por hora, llueva o no", "Seguro si me pasa algo en la calle", "Que el algoritmo no me bloquee sin explicación", "Cobrar en el día"]}},
  {"pos": 15, "label": "d05-16-rafaga", "tickets": 60, "tags": ["nucleo", "rafaga"], "content": {"scene": 16, "text": "Ráfaga: cinco pares, cinco segundos cada uno", "sceneItems": [{"item": "El repartidor, ¿trabajador o emprendedor?", "options": ["Trabajador", "Emprendedor"]}, {"item": "¿Repartirías?", "options": ["Sí", "No"]}, {"item": "¿Se lo contarías a tu familia?", "options": ["Sí", "No"]}, {"item": "¿Manejar o repartir?", "options": ["Manejar", "Repartir"]}, {"item": "¿Sueldo fijo o elegir tus horas?", "options": ["Sueldo fijo", "Elegir tus horas"]}]}}
]
$cards$::jsonb) as x(pos int, label text, tickets int, tags text[], content jsonb);

insert into drops.questions (format, label, content, card_type, timer_s, status, tags, reward_cash_usd, reward_tickets)
select 'scene', c.label, c.content, 'culture', null, 'active', array['en-camino', 'drop-05'] || c.tags, 0, c.tickets
from d05_cards c
where not exists (select 1 from drops.questions q where q.label = c.label);

update drops.questions q
set content = c.content, format = 'scene', card_type = 'culture', timer_s = null, reward_cash_usd = 0, reward_tickets = c.tickets,
    status = 'active', tags = array['en-camino', 'drop-05'] || c.tags
from d05_cards c
where q.label = c.label;

-- ---------- El Drop (borrador, solo mayores de 18, sin placa de inicio) ----------
insert into drops.drops (slug, name, status, season_id, config)
select 'en-camino', 'EN CAMINO', 'draft', (select id from economy.seasons where status = 'active'),
  jsonb_build_object(
    'minAge', 18,
    'timeoutMessage', 'Brutal eligió por vos.',
    'multiplierCheckpoints', '{}'::jsonb,
    'experience', jsonb_build_object('src', '/x/en-camino/index.html', 'background', '#07080A'),
    'onboarding', jsonb_build_object('mode', 'inline', 'before', jsonb_build_object('age', 6, 'zone', 8, 'gender', 12)),
    'join', jsonb_build_object('code', 'en-camino', 'open', false, 'max', 500),
    'splash', jsonb_build_object('mode', 'none', 'buttonText', 'ENTRO', 'staticLines', jsonb_build_array(), 'typewriterLines', jsonb_build_array()),
    'reveal', jsonb_strip_nulls(jsonb_build_object(
      'label', 'En camino', 'title', '', 'description', '', 'archetypes', jsonb_build_array(),
      'prize', coalesce(
        (select config->'reveal'->'prize' from drops.drops where slug = 'en-camino'),
        (select config->'reveal'->'prize' from drops.drops where slug = 'futuro'),
        (select config->'reveal'->'prize' from drops.drops where slug = 'dia-de-diciembre'))))
  ) || coalesce((select jsonb_build_object('previousOrders', config->'previousOrders') from drops.drops where slug = 'en-camino' and config ? 'previousOrders'), '{}'::jsonb)
on conflict (slug) do update set name = excluded.name, config = excluded.config, season_id = excluded.season_id;

delete from drops.drop_questions dq using drops.drops d where dq.drop_id = d.id and d.slug = 'en-camino';
insert into drops.drop_questions (drop_id, question_id, position, enabled)
select d.id, q.id, c.pos, true
from d05_cards c
join drops.questions q on q.label = c.label
join drops.drops d on d.slug = 'en-camino';

commit;
