-- Proyecto de Supabase en la nube = SOLO caché de Blizzard (capa 1).
-- La Edge Function "recoger" baja cada foto de Blizzard y la guarda cruda (sin pérdidas) en el bucket privado "estado";
-- "archivo" deja al PC listarlas y bajarlas. La base aquí casi no guarda nada: solo cron, Vault y metadatos de Storage.
-- Lo aplica montar_cache.sh, que sustituye :REF y :CLAVE_CRON (nunca se guardan en el repo).
-- Idempotente: se puede repetir.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Buckets: "estado" privado (crudo/<fuente>/<día>/<HHMM>.completa|delta.json.gz, estado y token del recolector),
-- "datos" público (partes Lua por fuente que escribe recoger).
insert into storage.buckets (id, name, public) values ('estado', 'estado', false)
  on conflict (id) do update set public = false;
insert into storage.buckets (id, name, public) values ('datos', 'datos', true)
  on conflict (id) do update set public = true;

-- Clave con la que cron llama a recoger (igual que el secreto CLAVE_CRON de las Edge Functions).
do $$
begin
  if exists (select 1 from vault.secrets where name = 'clave_cron') then
    perform vault.update_secret((select id from vault.secrets where name = 'clave_cron'), :'CLAVE_CRON');
  else
    perform vault.create_secret(:'CLAVE_CRON', 'clave_cron', 'x-clave de recoger');
  end if;
end $$;

-- Una tarea por fuente cada 10 minutos, escalonadas para no pisarse. Blizzard publica hacia el minuto :20 de cada hora;
-- recoger pregunta con If-Modified-Since, así que las llamadas sin foto nueva cuestan casi nada (304).
create or replace function public.cache_llamar(p_fuente text) returns bigint
language sql security definer set search_path = public, extensions as $f$
  select net.http_post(
    url := 'https://' || :'REF' || '.supabase.co/functions/v1/recoger?fuente=' || p_fuente,
    headers := jsonb_build_object('x-clave', (select decrypted_secret from vault.decrypted_secrets where name = 'clave_cron'),
                                  'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
$f$;
revoke all on function public.cache_llamar(text) from public, anon, authenticated;

select cron.schedule('cache-113i', '0-59/10 * * * *', $$select public.cache_llamar('113i')$$);
select cron.schedule('cache-113c', '2-59/10 * * * *', $$select public.cache_llamar('113c')$$);
select cron.schedule('cache-116i', '4-59/10 * * * *', $$select public.cache_llamar('116i')$$);
select cron.schedule('cache-116c', '6-59/10 * * * *', $$select public.cache_llamar('116c')$$);

-- Mantenimiento: que los registros de cron y pg_net no llenen el disco (lección del 2026-12-03).
create or replace function public.cache_limpiar() returns void
language sql security definer set search_path = public, extensions as $f$
  delete from cron.job_run_details where end_time < now() - interval '2 days';
  delete from net._http_response where created < now() - interval '1 day';
$f$;
revoke all on function public.cache_limpiar() from public, anon, authenticated;
select cron.schedule('cache-limpiar', '30 4 * * *', $$select public.cache_limpiar()$$);
