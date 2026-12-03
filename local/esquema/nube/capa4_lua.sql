-- COPIA de /mnt/project-files/forever-yoshi-trader/subastas-api/nube/sql/capa4_lua.sql con UN cambio (marcado LOCAL):
--   LOCAL: en fyt.publicar_lua la URL de Storage era https://<proyecto>.supabase.co/... y ahora es la pasarela local
--   http://api-gw:8000 (nombre del servicio en la red de Docker; la clave "service_role" sale de Vault y es la local).
-- Capa 4: genera un Lua por casa (Horda 113, Aguasnegras 116) y lo sube al bucket público "datos".
create or replace function fyt.lua(p_casa smallint, p_dias int default 14) returns text
language sql stable security definer set search_path = public as $$
with ult as (
  select distinct on (tipo, item) item, precio_min, listadas, ofertas, mediana
  from public.hora where casa = p_casa order by tipo, item, t desc),
act as (
  select string_agg(format('[%s]={%s,%s,%s,%s}', item, precio_min, listadas, ofertas, coalesce(mediana, precio_min)), ',' order by item) s
  from ult where listadas > 0 and precio_min is not null),
mov as (
  select (t at time zone 'Europe/Madrid')::date d, item,
         sum(pub) pub, sum(vend) vend, sum(cad) cad, sum(canc) canc, sum(dud) dud, sum(oro) oro
  from public.hora where casa = p_casa and horas is not null
    and t > now() - make_interval(days => p_dias)
  group by 1, 2 having sum(pub + vend + cad + canc + dud) > 0
  union all
  select fecha, item, pub, vend, cad, canc, dud, oro from public.dia
  where casa = p_casa and fecha > (now() at time zone 'Europe/Madrid')::date - p_dias
    and fecha < (select coalesce(min((t at time zone 'Europe/Madrid')::date), '2100-01-01') from public.hora where casa = p_casa)),
dias as (
  select d, string_agg(format('[%s]={%s,%s,%s,%s,%s,%s}', item, pub, vend, cad, canc, dud, oro), ',' order by item) s
  from (select d, item, sum(pub) pub, sum(vend) vend, sum(cad) cad, sum(canc) canc, sum(dud) dud, sum(oro) oro from mov group by 1, 2) x
  group by d),
horas as (
  select (t at time zone 'Europe/Madrid')::date d, sum(horas) h
  from (select distinct t, horas from public.hora where casa = p_casa and tipo = 'c' and horas is not null) x group by 1)
select concat_ws(E'\n',
  '-- Generado en Supabase (fyt.lua). No editar a mano.',
  'local P = ForeverYoshiTraderAPI_partes or {}',
  'ForeverYoshiTraderAPI_partes = P',
  format('P["%s"] = {casa=%s,foto=%s,generado=%s,region="eu",ruleset=1,version="sql-1",dias={},horas={}}',
    p_casa, p_casa, (select coalesce(max(extract(epoch from t))::bigint, 0) from fyt.fuente where casa = p_casa),
    extract(epoch from now())::bigint),
  format('P["%s"].actual = (function() return {%s} end)()', p_casa, (select coalesce(s, '') from act)),
  (select string_agg(format('P["%s"].dias["%s"] = (function() return {%s} end)()', p_casa, d, s), E'\n' order by d) from dias),
  (select string_agg(format('P["%s"].horas["%s"] = %s', p_casa, d, round(h::numeric, 2)), E'\n' order by d) from horas)
) || E'\n';
$$;

create or replace function fyt.publicar_lua(p_casa smallint, forzar boolean default false) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare tf timestamptz; tp timestamptz; sk text; r extensions.http_response; cuerpo text;
begin
  select max(t) into tf from fyt.fuente where casa = p_casa;
  select expira into tp from fyt.cache where clave = 'lua_' || p_casa;
  if not forzar and tp is not null and tp >= tf then return 'sin cambios'; end if;
  select decrypted_secret into sk from vault.decrypted_secrets where name = 'service_role';
  cuerpo := fyt.lua(p_casa);
  perform set_config('http.timeout_msec', '60000', true);
  select * into r from extensions.http(('POST',
    'http://api-gw:8000/storage/v1/object/datos/' || p_casa || '.lua',
    array[extensions.http_header('Authorization', 'Bearer ' || sk), extensions.http_header('apikey', sk),
          extensions.http_header('x-upsert', 'true'), extensions.http_header('Cache-Control', 'max-age=60')],
    'text/plain; charset=utf-8', cuerpo)::extensions.http_request);
  if r.status not in (200, 201) then raise exception 'storage % %', r.status, left(r.content, 200); end if;
  insert into fyt.cache values ('lua_' || p_casa, null, tf) on conflict (clave) do update set expira = excluded.expira;
  return format('%s.lua %s KB', p_casa, length(cuerpo) / 1024);
end $$;
revoke all on function fyt.lua(smallint, int), fyt.publicar_lua(smallint, boolean) from public, anon, authenticated;
