-- Ventas/día con una semana y perfil acumulado de ventas por hora del día (pedido por el usuario el 2026-11-29).
-- compactar_dias, antes de borrar las horas viejas, guarda: horas vigiladas del día (fyt.dia_horas) y suma las
-- ventas por hora del día y día de la semana (fyt.perfil_hora, fyt.perfil_dia) con sus horas vigiladas (fyt.perfil_obs).
create table if not exists fyt.dia_horas (casa smallint, tipo char(1), fecha date, h real, primary key (casa, tipo, fecha));
create table if not exists fyt.perfil_hora (casa smallint, item int, hora smallint, vend bigint, oro bigint, primary key (casa, item, hora));
create table if not exists fyt.perfil_dia (casa smallint, item int, dow smallint, vend bigint, primary key (casa, item, dow));
create table if not exists fyt.perfil_obs (casa smallint, tipo char(1), hora smallint, dow smallint, n int, primary key (casa, tipo, hora, dow));
alter table fyt.dia_horas enable row level security;
alter table fyt.perfil_hora enable row level security;
alter table fyt.perfil_dia enable row level security;
alter table fyt.perfil_obs enable row level security;

CREATE OR REPLACE FUNCTION fyt.compactar_dias(dias_horario integer DEFAULT 8, dias_diario integer DEFAULT 365)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare corte date := (now() at time zone 'Europe/Madrid')::date - dias_horario; filas int;
begin
  insert into public.dia
  select casa, tipo, item, (t at time zone 'Europe/Madrid')::date as fecha,
    sum(horas), sum(pub), sum(vend), sum(canc), sum(cad), sum(dud),
    sum(of_pub), sum(of_vend), sum(of_canc), sum(of_cad), sum(of_dud),
    sum(oro), min(venta_min), case when sum(vend) > 0 then (sum(oro) / sum(vend))::int end, max(venta_max),
    avg(listadas)::int, avg(ofertas)::int, min(precio_min), avg(p25)::int, avg(mediana)::int, avg(profundidad)::int
  from public.hora where (t at time zone 'Europe/Madrid')::date < corte
  group by 1,2,3,4
  on conflict (casa, tipo, item, fecha) do nothing;
  get diagnostics filas = row_count;

  -- horas vigiladas por día (para ventas/día con días resumidos)
  insert into fyt.dia_horas
  select casa, tipo, fecha, sum(horas) from (
    select distinct casa, tipo, t, horas, (t at time zone 'Europe/Madrid')::date fecha
    from public.hora where horas is not null and (t at time zone 'Europe/Madrid')::date < corte) x
  group by 1, 2, 3
  on conflict (casa, tipo, fecha) do nothing;

  -- perfil por hora del día y día de la semana (solo filas de una hora o dos; hora de Madrid)
  insert into fyt.perfil_obs
  select casa, tipo, extract(hour from t at time zone 'Europe/Madrid')::smallint, extract(isodow from t at time zone 'Europe/Madrid')::smallint, count(*)
  from (select distinct casa, tipo, t from public.hora where horas is not null and horas <= 3 and (t at time zone 'Europe/Madrid')::date < corte) x
  group by 1, 2, 3, 4
  on conflict (casa, tipo, hora, dow) do update set n = fyt.perfil_obs.n + excluded.n;
  insert into fyt.perfil_hora
  select casa, item, extract(hour from t at time zone 'Europe/Madrid')::smallint, sum(vend), sum(oro)
  from public.hora where vend > 0 and horas is not null and horas <= 3 and (t at time zone 'Europe/Madrid')::date < corte
  group by 1, 2, 3
  on conflict (casa, item, hora) do update set vend = fyt.perfil_hora.vend + excluded.vend, oro = fyt.perfil_hora.oro + excluded.oro;
  insert into fyt.perfil_dia
  select casa, item, extract(isodow from t at time zone 'Europe/Madrid')::smallint, sum(vend)
  from public.hora where vend > 0 and horas is not null and (t at time zone 'Europe/Madrid')::date < corte
  group by 1, 2, 3
  on conflict (casa, item, dow) do update set vend = fyt.perfil_dia.vend + excluded.vend;

  delete from public.hora where (t at time zone 'Europe/Madrid')::date < corte;
  delete from public.dia where fecha < corte - dias_diario;
  delete from fyt.dia_horas where fecha < corte - dias_diario;
  return filas;
end $function$;

-- Perfil acumulado de un objeto para "¿Cuándo se vende mejor?": lo ya compactado (las horas recientes las trae web_historial).
create or replace function public.web_perfil(p_item int)
returns jsonb language sql stable security definer set search_path to 'public'
as $$
  select jsonb_build_object(
    'horas', coalesce((select jsonb_agg(jsonb_build_array(casa, hora, vend, oro)) from fyt.perfil_hora where item = p_item and casa in (113, 116)), '[]'),
    'dias', coalesce((select jsonb_agg(jsonb_build_array(casa, dow, vend)) from fyt.perfil_dia where item = p_item and casa in (113, 116)), '[]'),
    'obs', coalesce((select jsonb_agg(jsonb_build_array(o.casa, o.hora, o.dow, o.n)) from fyt.perfil_obs o
             where o.casa in (113, 116) and o.tipo = coalesce((select tipo from public.resumen where item = p_item limit 1), 'c')), '[]'));
$$;
revoke all on function public.web_perfil(int) from public, anon;
grant execute on function public.web_perfil(int) to authenticated;

CREATE OR REPLACE FUNCTION fyt.refrescar_resumen(forzar boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    select casa, tipo, sum(h) h from (
      select casa, tipo, sum(horas) h from (select distinct casa, tipo, t, horas from public.hora where horas is not null) x group by 1, 2
      union all
      select casa, tipo, sum(h) from fyt.dia_horas where fecha >= (now() at time zone 'Europe/Madrid')::date - 7 group by 1, 2
    ) y group by 1, 2),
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
    from (
      select casa, item, t, pub, vend, cad, canc, dud, oro, of_vend, venta_min, venta_max, precio_min from public.hora where casa in (113, 116)
      union all
      -- días ya resumidos: completan una semana (las horas sueltas solo se guardan 3 días)
      select casa, item, ((fecha + time '12:00') at time zone 'Europe/Madrid'), pub, vend, cad, canc, dud, oro, of_vend, null, null, precio_min
      from public.dia where casa in (113, 116) and fecha >= (now() at time zone 'Europe/Madrid')::date - 7
    ) x group by 1, 2)
  select u.casa, u.item, u.tipo, u.t, u.precio_min, u.p25, u.mediana, u.listadas, u.ofertas, u.profundidad,
    coalesce(m.pub_24h, 0), coalesce(m.vend_24h, 0), coalesce(m.cad_24h, 0), coalesce(m.canc_24h, 0), coalesce(m.dud_24h, 0),
    coalesce(m.oro_24h, 0), m.vmin, m.vmax,
    coalesce(m.pub, 0), coalesce(m.vend, 0), coalesce(m.cad, 0), coalesce(m.canc, 0), coalesce(m.dud, 0), coalesce(m.oro, 0),
    coalesce(m.of_vend, 0), coalesce(m.dias_v, 0), m.pbajo, m.palto, coalesce(hh.h, 0)
  from ult u left join mv m using (casa, item) left join hh on hh.casa = u.casa and hh.tipo = u.tipo
  where u.listadas > 0 or coalesce(m.vend, 0) > 0;
  insert into fyt.cache values ('resumen_web', null, tf) on conflict (clave) do update set expira = excluded.expira;
  return format('%s filas', (select count(*) from public.resumen));
end $function$
;
