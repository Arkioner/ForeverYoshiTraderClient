-- Tareas programadas de mantenimiento (aprobadas por el usuario el 2026-11-29).
-- Fichas y nombres en inglés de objetos nuevos, cada hora.
select cron.schedule('fyt-objetos', '35 * * * *', $$set statement_timeout='240s'; select fyt.rellenar_objetos(150); select fyt.rellenar_nombres_en(150)$$);
-- El índice de fyt.activa se hincha rápido (12 MB -> 114 MB en dos días): se reconstruye cada día (tarda ~15 s).
select cron.schedule('fyt-reindex', '50 4 * * *', $$reindex index fyt.activa_pkey$$);  -- sin concurrently: tarda ~30 s; con concurrently pasaba de los 2 min y dejaba un índice inválido
