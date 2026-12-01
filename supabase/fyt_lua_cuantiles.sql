CREATE OR REPLACE FUNCTION fyt.lua(p_casa smallint, p_dias integer DEFAULT 14)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
cv as (
  -- cuantiles del precio medio de venta por hora (48 h): a qué precios compra de verdad el mercado
  select string_agg(format('[%s]={%s,%s,%s,%s,%s,%s,%s}', item, qs[1]::bigint, qs[2]::bigint, qs[3]::bigint, qs[4]::bigint, qs[5]::bigint, nv, coalesce(m12, 0)), ',' order by item) s
  from (select item, count(*) nv, percentile_cont(array[0.1,0.25,0.5,0.75,0.9]) within group (order by oro / vend) qs,
               max(oro / vend) filter (where t > now() - interval '12 hours') m12
        from public.hora where casa = p_casa and t > now() - interval '48 hours' and vend > 0 and oro > 0
        group by item having count(*) >= 6) x),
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
  (select string_agg(format('P["%s"].horas["%s"] = %s', p_casa, d, round(h::numeric, 2)), E'\n' order by d) from horas),
  -- global aparte (Fusion.lua del PC no la toca): cuantiles 10/25/50/75/90 del precio medio de venta por hora, horas con venta, máximo de 12 h
  'ForeverYoshiTraderAPI_cv = ForeverYoshiTraderAPI_cv or {}',
  format('ForeverYoshiTraderAPI_cv[%s] = (function() return {horas=%s,items={%s}} end)()', p_casa,
    (select count(distinct t) from public.hora where casa = p_casa and tipo = 'c' and t > now() - interval '48 hours'),
    (select coalesce(s, '') from cv)),
  -- objetos que Blizzard no describe (nuevos de Forever): el addon los mira en el juego y los sube (obj)
  format('ForeverYoshiTraderAPI_faltan = {%s}', (select coalesce(string_agg(item::text, ',' order by item), '') from (
    select distinct r.item from public.resumen r left join public.objeto o on o.id = r.item
    where o.id is null or (o.estado is distinct from 200 and o.icono is null) order by r.item limit 1000) f))
) || E'\n';
$function$
