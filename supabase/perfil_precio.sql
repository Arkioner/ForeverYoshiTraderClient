-- Perfil de PRECIO y OFERTA por hora del día (hora de Madrid), acumulado sin límite de días.
-- Para que el perfil no dependa de si el objeto subió o bajó de precio con las semanas, cada hora se guarda
-- relativa a la media de ese mismo día: 1000 = igual que la media del día, 950 = un 5 % más barato.
-- Una fila por (casa, objeto) con arrays de 24 (índice 1 = hora 0): n = horas observadas,
-- precio = suma de precio_min relativo (‰), oferta = suma de unidades listadas relativas (‰).
-- Solo objetos con ventas ese día y al menos 12 horas observadas. ~13k filas como mucho (pocos MB).
create table if not exists fyt.perfil_precio (
  casa   smallint not null,
  item   integer  not null,
  n      integer[] not null,
  precio bigint[]  not null,
  oferta bigint[]  not null,
  primary key (casa, item)
);

create or replace function fyt.sumar24(a anyarray, b anyarray) returns anyarray language sql immutable as $$
  select array_agg(coalesce(a[i], 0) + coalesce(b[i], 0) order by i) from generate_series(1, 24) i;
$$;

-- Añade al perfil los días de public.hora anteriores a `corte` (lo llama compactar_dias antes de borrar esas horas)
create or replace function fyt.acumular_perfil_precio(corte date) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare filas int;
begin
  with base as (
    select casa, item, (t at time zone 'Europe/Madrid')::date f, extract(hour from t at time zone 'Europe/Madrid')::int h,
           precio_min::numeric pm, coalesce(listadas, 0)::numeric li, coalesce(vend, 0) v
    from public.hora
    where horas is not null and horas <= 3 and precio_min > 0 and tipo in ('c', 'i') and (t at time zone 'Europe/Madrid')::date < corte
  ), dia as (
    select casa, item, f, avg(pm) pm, avg(li) li from base group by 1, 2, 3
    having count(*) >= 12 and sum(v) > 0 and avg(li) > 0
  ), r as (
    select b.casa, b.item, b.h, count(*)::int n, sum(round(1000 * b.pm / d.pm))::bigint rp, sum(round(1000 * b.li / d.li))::bigint rl
    from base b join dia d using (casa, item, f) group by 1, 2, 3
  ), arr as (
    select c.casa, c.item,
           array_agg(coalesce(r.n, 0) order by g) n, array_agg(coalesce(r.rp, 0) order by g) rp, array_agg(coalesce(r.rl, 0) order by g) rl
    from (select distinct casa, item from r) c cross join generate_series(0, 23) g
    left join r on r.casa = c.casa and r.item = c.item and r.h = g
    group by 1, 2
  )
  insert into fyt.perfil_precio (casa, item, n, precio, oferta)
  select casa, item, n, rp, rl from arr
  on conflict (casa, item) do update set
    n = fyt.sumar24(fyt.perfil_precio.n, excluded.n),
    precio = fyt.sumar24(fyt.perfil_precio.precio, excluded.precio),
    oferta = fyt.sumar24(fyt.perfil_precio.oferta, excluded.oferta);
  get diagnostics filas = row_count;
  return filas;
end $$;
revoke all on function fyt.acumular_perfil_precio(date) from public, anon, authenticated;

-- web_perfil: añade 'precios' = [[casa, n[24], precio[24], oferta[24]], ...]
create or replace function public.web_perfil(p_item integer)
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  select jsonb_build_object(
    'horas', coalesce((select jsonb_agg(jsonb_build_array(casa, hora, vend, oro)) from fyt.perfil_hora where item = p_item and casa in (113, 116)), '[]'),
    'dias', coalesce((select jsonb_agg(jsonb_build_array(casa, dow, vend)) from fyt.perfil_dia where item = p_item and casa in (113, 116)), '[]'),
    'obs', coalesce((select jsonb_agg(jsonb_build_array(o.casa, o.hora, o.dow, o.n)) from fyt.perfil_obs o
             where o.casa in (113, 116) and o.tipo = coalesce((select tipo from public.resumen where item = p_item limit 1), 'c')), '[]'),
    'precios', coalesce((select jsonb_agg(jsonb_build_array(casa, n, precio, oferta)) from fyt.perfil_precio where item = p_item and casa in (113, 116)), '[]'));
$function$;

-- compactar_dias (versión actual, con la llamada al perfil de precio)
CREATE OR REPLACE FUNCTION fyt.compactar_dias(dias_horario integer DEFAULT 8, dias_diario integer DEFAULT 365)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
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

  -- perfil de precio y oferta por hora del día (relativo a la media de cada día), antes de borrar las horas
  perform fyt.acumular_perfil_precio(corte);
  delete from public.hora where (t at time zone 'Europe/Madrid')::date < corte;
  delete from public.dia where fecha < corte - dias_diario;
  delete from fyt.dia_horas where fecha < corte - dias_diario;
  return filas;
end $function$
;
