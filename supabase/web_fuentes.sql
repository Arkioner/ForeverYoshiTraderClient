-- Fuentes de datos por casa: API de Blizzard y escaneos del juego de cada usuario, con su última hora y nº de objetos.
-- La consulta tarda varios segundos (cuenta ~400k subastas), así que se guarda en una tabla
-- que se rehace cada 10 minutos desde fyt.refrescar_resumen (cron fyt-resumen).
create table if not exists fyt.fuentes_web (casa smallint, origen text, detalle text, quien text, ultima timestamptz, objetos bigint, subastas bigint);

create or replace function fyt.refrescar_fuentes() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from fyt.fuentes_web;
  insert into fyt.fuentes_web
  -- API de Blizzard (foto horaria): objetos sueltos y apilables
  select f.casa, 'api'::text, case f.tipo when 'c' then 'apilables' else 'objetos sueltos' end, 'API de Blizzard'::text, f.t,
         (select count(distinct a.item) from fyt.activa a where a.casa = f.casa and a.tipo = f.tipo),
         (select count(*) from fyt.activa a where a.casa = f.casa and a.tipo = f.tipo)
  from fyt.fuente f where f.casa in (113, 116)
  union all
  -- Escaneos del juego (resumen por objeto): último de cada usuario y tipo de escaneo
  select o.casa, 'juego'::text, case o.fuente when 'total' then 'escaneo total' when 'paginas' then 'escaneo de Auctionator' else o.fuente end,
         o.usuario, o.t, count(distinct o.item), null::bigint
  from public.obs_resumen o
  join (select usuario, casa, fuente, max(t) t from public.obs_resumen where casa in (113, 116) group by 1, 2, 3) u
    on u.usuario = o.usuario and u.casa = o.casa and u.fuente = o.fuente and u.t = o.t
  group by o.casa, o.fuente, o.usuario, o.t
  union all
  -- Escaneos detallados (libro de órdenes por objeto) de las últimas 24 h
  select c.casa, 'juego'::text, 'escaneo detallado (24 h)'::text, c.usuario, max(c.t), count(distinct c.item), sum(c.n)::bigint
  from public.obs_libro_cab c where c.casa in (113, 116) and c.t > now() - interval '24 hours'
  group by c.casa, c.usuario
;
end $$;
revoke all on function fyt.refrescar_fuentes() from public, anon, authenticated;

create or replace function public.web_fuentes()
returns table (casa smallint, origen text, detalle text, quien text, ultima timestamptz, objetos bigint, subastas bigint)
language sql stable security definer set search_path = public as $$
  select * from fyt.fuentes_web order by casa, ultima desc;
$$;
revoke all on function public.web_fuentes() from public, anon;
grant execute on function public.web_fuentes() to authenticated;
