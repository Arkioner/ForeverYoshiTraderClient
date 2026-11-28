-- Fase 1 de la web: nombres de objetos, resumen por objeto y funciones de lectura públicas.
-- Se aplica en el proyecto Supabase ForeverYoshiTradePlugin (ref epudjyptckzvhganqtsx).

-- 1. Catálogo de objetos (nombre en español, calidad, clase, icono), rellenado desde la API de Blizzard
create table if not exists public.objeto (
  id int primary key,
  nombre text,
  calidad text,
  clase text,
  subclase text,
  nivel int,
  nivel_req int,
  vendedor bigint,
  apilable boolean,
  icono text,
  estado smallint,              -- status HTTP de la ficha (200 bien, 404 no existe)
  intento timestamptz default now()
);
alter table public.objeto enable row level security;
drop policy if exists lectura on public.objeto;
create policy lectura on public.objeto for select to anon, authenticated using (true);
grant select on public.objeto to anon, authenticated;

create or replace function fyt.rellenar_objetos(p_n int default 100) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare it int; ns text; r extensions.http_response; m extensions.http_response; j jsonb; tok text; hechos int := 0;
begin
  if not pg_try_advisory_xact_lock(hashtext('fyt.rellenar_objetos')) then return -1; end if;
  perform set_config('http.timeout_msec', '15000', true);
  tok := fyt.token();
  for it in
    select x.item from (select distinct item from fyt.activa) x
    where not exists (select 1 from public.objeto o where o.id = x.item
                      and (o.estado in (200, 404) or o.intento > now() - interval '1 hour'))
    limit p_n
  loop
    begin
      ns := 'static-forever-eu';
      select * into r from extensions.http(('GET',
        'https://eu.api.blizzard.com/data/wow/item/' || it || '?namespace=' || ns || '&locale=es_ES',
        array[extensions.http_header('Authorization', 'Bearer ' || tok)], null, null)::extensions.http_request);
      -- Unos 3000 objetos (recetas, piezas de Era) no están en el namespace de Forever: se buscan en Classic Era
      if r.status = 404 then
        ns := 'static-classic1x-eu';
        select * into r from extensions.http(('GET',
          'https://eu.api.blizzard.com/data/wow/item/' || it || '?namespace=' || ns || '&locale=es_ES',
          array[extensions.http_header('Authorization', 'Bearer ' || tok)], null, null)::extensions.http_request);
      end if;
      if r.status = 200 then
        j := r.content::jsonb;
        select * into m from extensions.http(('GET',
          'https://eu.api.blizzard.com/data/wow/media/item/' || it || '?namespace=' || ns,
          array[extensions.http_header('Authorization', 'Bearer ' || tok)], null, null)::extensions.http_request);
        insert into public.objeto (id, nombre, calidad, clase, subclase, nivel, nivel_req, vendedor, apilable, icono, estado, intento)
        values (it, j->>'name', j->'quality'->>'type', j->'item_class'->>'name', j->'item_subclass'->>'name',
                (j->>'level')::int, (j->>'required_level')::int, (j->>'sell_price')::bigint, (j->>'is_stackable')::boolean,
                case when m.status = 200 then (m.content::jsonb)->'assets'->0->>'value' end, 200, now())
        on conflict (id) do update set nombre = excluded.nombre, calidad = excluded.calidad, clase = excluded.clase,
          subclase = excluded.subclase, nivel = excluded.nivel, nivel_req = excluded.nivel_req, vendedor = excluded.vendedor,
          apilable = excluded.apilable, icono = excluded.icono, estado = 200, intento = now();
      else
        if r.status = 401 then delete from fyt.cache where clave = 'token'; exit; end if;
        insert into public.objeto (id, estado, intento) values (it, r.status, now())
        on conflict (id) do update set estado = excluded.estado, intento = now();
      end if;
      hechos := hechos + 1;
    exception when others then
      insert into public.objeto (id, estado, intento) values (it, 0, now())
      on conflict (id) do update set estado = 0, intento = now();
    end;
  end loop;
  return hechos;
end $$;
revoke all on function fyt.rellenar_objetos(int) from public, anon, authenticated;

-- 2. Resumen por casa y objeto: foto actual + movimientos de 24 h y de todo lo guardado
create table if not exists public.resumen (
  casa smallint, item int, tipo char(1),
  t_foto timestamptz,             -- última vez que cambió la foto de este objeto
  precio_min bigint, p25 bigint, mediana bigint, listadas int, ofertas int, profundidad int,
  pub_24h int, vend_24h int, cad_24h int, canc_24h int, dud_24h int, oro_24h bigint,
  venta_min_24h bigint, venta_max_24h bigint,
  pub_tot int, vend_tot int, cad_tot int, canc_tot int, dud_tot int, oro_tot bigint,
  of_vend_tot int, dias_con_venta int,
  precio_min_bajo bigint, precio_min_alto bigint,   -- rango del precio mínimo en lo guardado
  horas_tot real,                 -- horas comparadas de la casa (base de "ventas por día")
  primary key (casa, item)
);
alter table public.resumen enable row level security;
drop policy if exists lectura on public.resumen;
create policy lectura on public.resumen for select to anon, authenticated using (true);
grant select on public.resumen to anon, authenticated;

create or replace function fyt.refrescar_resumen(forzar boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare tf timestamptz; tp timestamptz;
begin
  begin perform fyt.refrescar_fuentes(); exception when others then null; end;
  begin perform fyt.refrescar_precio_juego(); exception when others then null; end;  -- precio al minuto (web_mejoras.sql)  -- fuentes de la cabecera (web_fuentes.sql)
  select max(t) into tf from fyt.fuente where casa in (113, 116);
  select expira into tp from fyt.cache where clave = 'resumen_web';
  if not forzar and tp is not null and tp >= tf then return 'sin cambios'; end if;
  perform set_config('work_mem', '48MB', true);
  delete from public.resumen;
  insert into public.resumen
  with ult as (
    select distinct on (casa, item) casa, item, tipo, t, precio_min, p25, mediana, listadas, ofertas, profundidad
    from public.hora where casa in (113, 116) order by casa, item, t desc),
  hh as (
    select casa, tipo, sum(horas) h from (select distinct casa, tipo, t, horas from public.hora where horas is not null) x group by 1, 2),
  mv as (
    select casa, item,
      sum(pub) filter (where t > now() - interval '24 hours') pub_24h,
      sum(vend) filter (where t > now() - interval '24 hours') vend_24h,
      sum(cad) filter (where t > now() - interval '24 hours') cad_24h,
      sum(canc) filter (where t > now() - interval '24 hours') canc_24h,
      sum(dud) filter (where t > now() - interval '24 hours') dud_24h,
      sum(oro) filter (where t > now() - interval '24 hours') oro_24h,
      min(venta_min) filter (where t > now() - interval '24 hours') vmin,
      max(venta_max) filter (where t > now() - interval '24 hours') vmax,
      sum(pub) pub, sum(vend) vend, sum(cad) cad, sum(canc) canc, sum(dud) dud, sum(oro) oro, sum(of_vend) of_vend,
      count(distinct (t at time zone 'Europe/Madrid')::date) filter (where vend > 0) dias_v,
      min(precio_min) pbajo, max(precio_min) palto
    from public.hora where casa in (113, 116) group by 1, 2)
  select u.casa, u.item, u.tipo, u.t, u.precio_min, u.p25, u.mediana, u.listadas, u.ofertas, u.profundidad,
    coalesce(m.pub_24h, 0), coalesce(m.vend_24h, 0), coalesce(m.cad_24h, 0), coalesce(m.canc_24h, 0), coalesce(m.dud_24h, 0),
    coalesce(m.oro_24h, 0), m.vmin, m.vmax,
    coalesce(m.pub, 0), coalesce(m.vend, 0), coalesce(m.cad, 0), coalesce(m.canc, 0), coalesce(m.dud, 0), coalesce(m.oro, 0),
    coalesce(m.of_vend, 0), coalesce(m.dias_v, 0), m.pbajo, m.palto, coalesce(hh.h, 0)
  from ult u left join mv m using (casa, item) left join hh on hh.casa = u.casa and hh.tipo = u.tipo
  where u.listadas > 0 or coalesce(m.vend, 0) > 0;
  insert into fyt.cache values ('resumen_web', null, tf) on conflict (clave) do update set expira = excluded.expira;
  return format('%s filas', (select count(*) from public.resumen));
end $$;
revoke all on function fyt.refrescar_resumen(boolean) from public, anon, authenticated;

-- 3. Lectura pública: estado de los datos e historial horario de un objeto
create or replace function public.web_estado() returns table (casa smallint, tipo char(1), ultima_foto timestamptz, resumen timestamptz, desde timestamptz)
language sql stable security definer set search_path = public as $$
  select f.casa, f.tipo, f.t, (select expira from fyt.cache where clave = 'resumen_web'),
         (select min(h.t) from public.hora h where h.casa = f.casa and h.tipo = f.tipo)
  from fyt.fuente f where f.casa in (113, 116) order by 1, 2;
$$;
create or replace function public.web_historial(p_item int, p_dias int default 30)
returns table (casa smallint, t timestamptz, horas real, pub int, vend int, cad int, canc int, dud int, oro bigint,
               venta_min int, venta_max int, listadas int, ofertas int, precio_min int, p25 int, mediana int, profundidad int)
language sql stable security definer set search_path = public as $$
  select casa, t, horas, pub, vend, cad, canc, dud, oro, venta_min, venta_max, listadas, ofertas, precio_min, p25, mediana, profundidad
  from public.hora where item = p_item and casa in (113, 116) and t > now() - make_interval(days => least(greatest(p_dias, 1), 400))
  order by t;
$$;
revoke all on function public.web_estado(), public.web_historial(int, int) from public;
grant execute on function public.web_estado(), public.web_historial(int, int) to anon, authenticated;
