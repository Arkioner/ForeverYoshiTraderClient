CREATE OR REPLACE FUNCTION fyt.limpiar()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a int; b int; c int;
begin
  -- escaneos del juego: ya aplicados a fyt.activa; se guarda 1 día; el bruto largo está en Storage (fotos) y en el PC (escaneos)
  delete from public.obs_libro where t < now() - interval '1 day'; get diagnostics a = row_count;
  delete from public.obs_libro_cab where t < now() - interval '1 day' and aplicado;
  delete from public.obs_resumen where t < now() - interval '1 day'; get diagnostics b = row_count;
  delete from public.subidas where en < now() - interval '30 days';
  delete from cron.job_run_details where end_time < now() - interval '3 days'; get diagnostics c = row_count;
  delete from fyt.registro where en < now() - interval '30 days';
  return jsonb_build_object('libro', a, 'resumen', b, 'cron', c);
end $function$
