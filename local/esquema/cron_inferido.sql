-- TAREAS PROGRAMADAS (pg_cron) de la recogida y el mantenimiento en local.
--
-- INFERIDO: el cron.schedule de estas tareas nunca estuvo en un archivo del repo. Los nombres y horarios son una
-- propuesta deducida de los comentarios del código ("cada 10 minutos por fuente, escalonadas", "cron fyt-resumen",
-- compactación diaria a los 3 días) y de que Blizzard publica cada hora hacia el minuto :22.
-- Lo aplica crear_de_cero.sh (como postgres). Se puede repetir: cron.schedule con el mismo nombre sustituye la tarea.
--
-- En modo directo, cada 10 minutos se pregunta a Blizzard por cada fuente con If-Modified-Since: si no hay foto nueva responde 304
-- y fyt.procesar sale en milisegundos. fyt.procesar usa fyt.token(), que lee de Vault 'blizzard_client_id' y 'blizzard_client_secret'
-- (los carga crear_de_cero.sh desde BLIZZARD_CLIENT_ID/SECRET de .env). En modo cache no hace falta Blizzard.

-- Recogida, según MODO_RECOGIDA de .env (crear_de_cero.sh lo exporta; por defecto "cache"). Se crean las tareas de un modo y se
-- quitan las del otro, así que cambiar de modo es cambiar la variable y repetir crear_de_cero.
--   cache   fyt-ingerir cada 5 min: llama a la Edge Function "ingerir" (por pg_net, con la URL interna de la pasarela y la
--           clave_cron de Vault), que lee las fotos crudas de la caché de la nube (CACHE_URL/CACHE_CLAVE) y/o del archivo del PC
--           (ARCHIVO_CARPETA) y las procesa en orden con fyt.procesar_foto. Se pone al día con todo lo que se perdió.
--   directo cuatro tareas fyt-procesar-*: cada 10 min por fuente, fyt.procesar baja la foto de Blizzard (c = commodities de toda
--           la región de la casa, i = subastas de la casa), escalonadas 2 minutos para que no corran a la vez las consultas pesadas.
\getenv modo MODO_RECOGIDA
select coalesce(nullif(:'modo', ''), 'cache') = 'directo' as directo \gset
select :'modo' not in ('', 'cache', 'directo') as modo_malo \gset
\if :modo_malo
  \echo 'ERROR: MODO_RECOGIDA debe ser cache o directo'
  select 1/0;
\endif
\if :directo
  select cron.unschedule(jobid) from cron.job where jobname = 'fyt-ingerir';
  select cron.schedule('fyt-procesar-113c', '3-59/10 * * * *', $$set statement_timeout='900s'; select fyt.procesar(113::smallint, 'c')$$);
  select cron.schedule('fyt-procesar-113i', '5-59/10 * * * *', $$set statement_timeout='900s'; select fyt.procesar(113::smallint, 'i')$$);
  select cron.schedule('fyt-procesar-116c', '7-59/10 * * * *', $$set statement_timeout='900s'; select fyt.procesar(116::smallint, 'c')$$);
  select cron.schedule('fyt-procesar-116i', '9-59/10 * * * *', $$set statement_timeout='900s'; select fyt.procesar(116::smallint, 'i')$$);
\else
  select cron.unschedule(jobid) from cron.job where jobname like 'fyt-procesar-%';
  select cron.schedule('fyt-ingerir', '*/5 * * * *', $$select net.http_post(
    url := 'http://api-gw:8000/functions/v1/ingerir',
    headers := jsonb_build_object('x-clave', (select decrypted_secret from vault.decrypted_secrets where name = 'clave_cron')),
    timeout_milliseconds := 900000)$$);
\endif

-- Resumen para la web (public.resumen, fyt.fuentes_web, precio_juego) y los .lua del addon: tras las cuatro fuentes.
-- Las dos funciones comparan con la hora de la última foto y devuelven 'sin cambios' si no hay nada nuevo.
select cron.schedule('fyt-resumen', '*/10 * * * *', $$set statement_timeout='600s'; select fyt.refrescar_resumen()$$);
select cron.schedule('fyt-lua-113', '2-59/10 * * * *', $$set statement_timeout='300s'; select fyt.publicar_lua(113::smallint)$$);
select cron.schedule('fyt-lua-116', '4-59/10 * * * *', $$set statement_timeout='300s'; select fyt.publicar_lua(116::smallint)$$);

-- Detalles de subasta subidos desde el juego aún sin aplicar (la función "subir" ya lo llama tras cada subida; esto es la red de seguridad)
select cron.schedule('fyt-libros', '1-59/10 * * * *', $$set statement_timeout='120s'; select public.fyt_aplicar_libros()$$);

-- Una vez al día (hora del servidor, UTC): compactar horas en días y acumular los perfiles.
-- compactar_dias(14, 3650) = 14 días con detalle por hora y 10 años por día. En local el disco no limita (la nube gratis usaba 3 y 30 por espacio)
-- (el valor por defecto de la función es 8 y 365; cambiar aquí si se quiere conservar más detalle).
select cron.schedule('fyt-compactar', '20 4 * * *', $$set statement_timeout='1800s'; select fyt.compactar_dias(14, 3650)$$);

-- Ya creados por sus propios archivos (no se repiten aquí): fyt-limpiar (nube/limpieza.sql), fyt-objetos y fyt-reindex
-- (../../supabase/cron_mantenimiento.sql).
--
-- La función Edge "recoger" (baja las fotos crudas a Storage) NO se programa en local: la que recoge es la de la nube
-- (modo cache) o fyt.procesar (modo directo). Para usarla igualmente (requiere BLIZZARD_* y CLAVE_CRON en .env):
-- select cron.schedule('fyt-recoger-113c', '5-59/10 * * * *', $$select net.http_post(
--   url := 'http://api-gw:8000/functions/v1/recoger?fuente=113c',
--   headers := jsonb_build_object('x-clave', (select decrypted_secret from vault.decrypted_secrets where name = 'clave_cron')))$$);
