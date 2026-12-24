-- DROP 05 · EN CAMINO: la edad, la zona y el género se piden más adelante (24 Dic 2026).
--
-- Solo le dice al embudo del panel antes de qué escena va cada dato; en el juego lo decide la página (BEFORE en
-- apps/drops/public/x/en-camino/index.html). Correr después de publicarla. Correrlo de nuevo no cambia nada.

update drops.drops
set config = jsonb_set(config, '{onboarding,before}', '{"age": 6, "zone": 8, "gender": 12}'::jsonb)
where slug = 'en-camino';
