-- Repitencia de la base de WhatsApp en el Drop 03 (solo lectura).
--
-- Base = nodos con WhatsApp real (no invitados +999…), que no estén bloqueados ni archivados, que no se hayan dado
-- de baja y que ya existían cuando se publicó el Drop 03. Los que llegan después (anuncios, amigos) no cuentan como base.
-- Repitió = terminó el Drop 03. Si jugó desde un anuncio y después reclamó con su número, la partida pasa a su nodo
-- (claimWebTickets), así que también cuenta.
-- Además: de los que terminaron "Tu tribu", cuántos terminaron el 03.

with d03 as (select id, coalesce(published_at, now()) as cutoff from drops.drops where slug = 'dia-de-diciembre'),
     tribu as (select id from drops.drops where slug = 'tribu'),
     base as (
       select n.id, p.pseudonym_id
       from core.nodes n
       join core.node_pseudonyms p on p.node_id = n.id
       left join messaging.contacts c on c.node_id = n.id
       where n.phone_e164 not like '+999%'
         and n.status not in ('blocked', 'archived')
         and c.opted_out_at is null
         and n.created_at < (select cutoff from d03)
     ),
     done03 as (select distinct pseudonym_id from drops.sessions where drop_id = (select id from d03) and status = 'completed'),
     done_tribu as (select distinct pseudonym_id from drops.sessions where drop_id = (select id from tribu) and status = 'completed')
select
  (select count(*) from base) as base_whatsapp,
  (select count(*) from base b join done03 x using (pseudonym_id)) as base_que_jugo_03,
  round(100.0 * (select count(*) from base b join done03 x using (pseudonym_id)) / nullif((select count(*) from base), 0), 1) as repitencia_base_pct,
  (select count(*) from base b join done_tribu t using (pseudonym_id)) as base_que_jugo_tribu,
  (select count(*) from base b join done_tribu t using (pseudonym_id) join done03 x using (pseudonym_id)) as tribu_y_03,
  round(100.0 * (select count(*) from base b join done_tribu t using (pseudonym_id) join done03 x using (pseudonym_id))
        / nullif((select count(*) from base b join done_tribu t using (pseudonym_id)), 0), 1) as repitencia_tribu_pct,
  (select count(*) from done03) as total_que_jugo_03;
