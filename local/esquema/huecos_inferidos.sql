-- OBJETOS QUE EL CÓDIGO USA PERO CUYO SQL NO ESTÁ EN NINGÚN ARCHIVO DEL REPO (ver INVENTARIO.md, sección HUECOS).
--
-- ATENCIÓN: esto es una RECONSTRUCCIÓN POR DEDUCCIÓN, no una copia de lo que hay en la nube. No se ha podido
-- probar contra una base real. Usar SOLO si no hay copia de la nube (si restauras con restaurar_de_la_nube.ps1,
-- estos objetos ya vienen en la copia y este archivo NO se debe ejecutar: chocaría).
--
-- Cada bloque indica de dónde sale cada columna/firma. Lo dudoso lleva "INFERIDO".
-- Se ejecuta como postgres:  psql -U postgres -d postgres -f huecos_inferidos.sql   (antes de los .sql de supabase/)

create schema if not exists fyt;
grant usage on schema fyt to service_role;

-- fyt.cache(clave, valor, expira). Evidencia: insert into fyt.cache values ('resumen_web', null, tf) y
-- select expira from fyt.cache where clave = 'resumen_web'; delete from fyt.cache where clave = 'token'.
create table if not exists fyt.cache (clave text primary key, valor text, expira timestamptz);
alter table fyt.cache enable row level security;

-- public.hora: una fila por casa, tipo, objeto y foto con cambios. Columnas y orden de fyt.procesar (insert ... into public.hora)
-- y tipos de web_historial (venta_min, precio_min, p25, mediana, profundidad = integer). La clave sale de
-- "on conflict (casa, tipo, item, t)" y del comentario de web_historial_dia.sql.
create table if not exists public.hora (
  casa smallint not null, tipo char(1) not null, item int not null, t timestamptz not null,
  horas real,
  pub int, vend int, canc int, cad int, dud int,
  of_pub int, of_vend int, of_canc int, of_cad int, of_dud int,
  oro bigint, venta_min int, venta_max int,
  listadas int, ofertas int, precio_min int, p25 int, mediana int, profundidad int,
  primary key (casa, tipo, item, t)
);
alter table public.hora enable row level security;   -- "tablas crudas no legibles" con la clave publicable (docs/datos.md)
revoke all on public.hora from anon, authenticated;

-- public.dia: días ya compactados. El orden de columnas es el de fyt.compactar_dias (insert into public.dia select ...),
-- los nombres con sufijo _media salen de web_historial_dia.sql. INFERIDO: el nombre de la columna 18 (media de venta
-- por unidad = oro / vend); no lo usa ningún otro SQL ni la web, se llama aquí "venta_media".
create table if not exists public.dia (
  casa smallint not null, tipo char(1) not null, item int not null, fecha date not null,
  horas real,
  pub int, vend int, canc int, cad int, dud int,
  of_pub int, of_vend int, of_canc int, of_cad int, of_dud int,
  oro bigint, venta_min int, venta_media int, venta_max int,
  listadas_media int, ofertas_media int, precio_min int, p25_media int, mediana_media int, profundidad_media int,
  primary key (casa, tipo, item, fecha)
);
alter table public.dia enable row level security;
revoke all on public.dia from anon, authenticated;

-- fyt.token(): token OAuth de Blizzard, cacheado en fyt.cache('token'). Lo usan fyt.procesar, fyt.rellenar_objetos y
-- fyt.rellenar_nombres_en. INFERIDO TODO: no se sabe dónde guardaba id y secreto; aquí se leen de Vault con los nombres
-- 'blizzard_client_id' y 'blizzard_client_secret' (créalos con vault.create_secret).
create or replace function fyt.token() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare t text; ex timestamptz; cid text; sec text; r extensions.http_response; j jsonb;
begin
  select valor, expira into t, ex from fyt.cache where clave = 'token';
  if t is not null and t <> '' and ex > now() then return t; end if;
  select decrypted_secret into cid from vault.decrypted_secrets where name = 'blizzard_client_id';
  select decrypted_secret into sec from vault.decrypted_secrets where name = 'blizzard_client_secret';
  if cid is null or sec is null then raise exception 'faltan los secretos de Vault blizzard_client_id / blizzard_client_secret'; end if;
  select * into r from extensions.http(('POST', 'https://oauth.battle.net/token',
    array[extensions.http_header('Authorization',
          'Basic ' || replace(encode(convert_to(cid || ':' || sec, 'UTF8'), 'base64'), E'\n', ''))],
    'application/x-www-form-urlencoded', 'grant_type=client_credentials')::extensions.http_request);
  if r.status <> 200 then raise exception 'token blizzard %', r.status; end if;
  j := r.content::jsonb;
  insert into fyt.cache values ('token', j->>'access_token', now() + make_interval(secs => coalesce((j->>'expires_in')::int, 86400) - 900))
  on conflict (clave) do update set valor = excluded.valor, expira = excluded.expira;
  return j->>'access_token';
end $$;
revoke all on function fyt.token() from public, anon, authenticated;
