-- DROP 05 · EN CAMINO: abre con el juego de frenar (pedido de Nacho, 23 Dic 2026).
--
-- Solo cambia el orden, sin tocar cartas ni respuestas. Quien ya había empezado termina con el orden de antes: queda
-- guardado en config.previousOrders y sube la versión del Drop (ver orderForVersion en apps/api/lib/drops-game.ts).
-- Correr recién con esa versión del API y de la página publicadas. Correrlo de nuevo no hace nada.

begin;

create temp table d05_first on commit drop as
select d.id as drop_id, q.id as question_id, dq.position
from drops.drops d
join drops.drop_questions dq on dq.drop_id = d.id
join drops.questions q on q.id = dq.question_id
where d.slug = 'en-camino' and q.label = 'd05-09-frena' and dq.position > 0;

update drops.drops d
set version = d.version + 1,
    config = jsonb_set(d.config, '{previousOrders}', coalesce(d.config->'previousOrders', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'through', d.version,
      'cards', (select jsonb_agg(q.label order by dq.position) from drops.drop_questions dq join drops.questions q on q.id = dq.question_id where dq.drop_id = d.id and dq.enabled))))
from d05_first f where d.id = f.drop_id;

update drops.drop_questions dq
set position = case when dq.question_id = f.question_id then 0 else dq.position + 1 end
from d05_first f where dq.drop_id = f.drop_id and dq.position <= f.position;

commit;
