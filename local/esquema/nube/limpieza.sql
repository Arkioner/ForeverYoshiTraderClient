-- COPIA sin cambios de /mnt/project-files/forever-yoshi-trader/subastas-api/nube/sql/limpieza.sql
create or replace function fyt.limpiar() returns jsonb language plpgsql security definer set search_path = public as $$
declare a int; b int; c int;
begin
  -- escaneos del juego: ya aplicados a fyt.activa; se guardan 3 días por si hay que reprocesar
  delete from public.obs_libro where t < now() - interval '3 days'; get diagnostics a = row_count;
  delete from public.obs_libro_cab where t < now() - interval '3 days' and aplicado;
  delete from public.obs_resumen where t < now() - interval '8 days'; get diagnostics b = row_count;
  delete from public.subidas where en < now() - interval '30 days';
  delete from cron.job_run_details where end_time < now() - interval '3 days'; get diagnostics c = row_count;
  delete from fyt.registro where en < now() - interval '30 days';
  return jsonb_build_object('libro', a, 'resumen', b, 'cron', c);
end $$;
revoke all on function fyt.limpiar() from public, anon, authenticated;
select cron.schedule('fyt-limpiar', '40 4 * * *', 'select fyt.limpiar()');
select fyt.limpiar();
