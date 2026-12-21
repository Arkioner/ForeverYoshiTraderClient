-- Objetos cuyo precio baja y vuelve a subir (vaivén): para comprar abajo y vender arriba en la misma casa.
-- Serie diaria por casa y objeto: días compactados (public.dia) más los días recientes aún por horas (public.hora).
--   pmin  = precio barato del día: media diaria del cuartil barato de las ofertas (p25). No se usa el mínimo
--           absoluto porque una sola oferta suelta a precio raro lo movía y salían ciclos falsos.
--   venta = precio medio al que se vendió ese día (oro / unidades vendidas)
-- bajo / alto = percentiles 20 y 80 del pmin diario. Un día está "abajo" si pmin cae en el cuarto inferior del
-- recorrido bajo..alto y "arriba" si cae en el cuarto superior. Un ciclo = pasar de abajo a arriba.
-- venta_alta = precio medio real de lo vendido en los días "arriba" y vend_alta = unidades vendidas por día "arriba":
-- el beneficio se calcula con eso, no con el precio alto anunciado, porque muchas veces arriba no se vende.
-- Solo salen objetos con ventas en días "arriba" a un precio que, tras la comisión, supera el precio bajo.
-- Solo salen objetos con al menos p_min_dias días de datos, 2 ciclos, alto >= bajo × 1,25 y al menos
-- una venta cada dos días.
-- Idempotente.
drop function if exists public.web_rebotes(integer, integer);
create or replace function public.web_rebotes(p_dias integer default 21, p_min_dias integer default 7)
returns table(casa smallint, item integer, dias integer, ciclos integer, bajo integer, alto integer,
              venta_media integer, vend_dia real, venta_alta integer, vend_alta real, ultimo_pmin integer, ultimo_dia date, serie integer[])
language sql stable security definer set search_path to 'public'
as $$
  with lim as (
    select (now() at time zone 'Europe/Madrid')::date as hoy, least(greatest(p_dias, 5), 120) as n
  ), d as (
    select x.casa, x.item, x.fecha, round(avg(x.pmin))::int as pmin, sum(x.oro) as oro, sum(x.vend) as vend
    from (
      select d.casa, d.item, d.fecha, d.p25_media as pmin, coalesce(d.oro, 0) as oro, coalesce(d.vend, 0) as vend
      from public.dia d, lim
      where d.casa in (113, 116) and d.fecha > lim.hoy - lim.n
      union all
      select h.casa, h.item, (h.t at time zone 'Europe/Madrid')::date, h.p25, coalesce(h.oro, 0), coalesce(h.vend, 0)
      from public.hora h, lim
      where h.casa in (113, 116) and h.t > now() - make_interval(days => lim.n)
        and not exists (select 1 from public.dia d2 where d2.casa = h.casa and d2.tipo = h.tipo and d2.item = h.item
                        and d2.fecha = (h.t at time zone 'Europe/Madrid')::date)
    ) x
    where x.pmin > 0
    group by 1, 2, 3
  ), s as (
    select d.casa, d.item, count(*)::int as dias,
           percentile_cont(0.2) within group (order by d.pmin) as bajo,
           percentile_cont(0.8) within group (order by d.pmin) as alto,
           sum(d.oro) as oro, sum(d.vend) as vend
    from d group by 1, 2
    having count(*) >= greatest(p_min_dias, 4) and sum(d.vend) * 2 >= count(*)
  ), e as (
    select d.casa, d.item, d.fecha, d.pmin, d.oro, d.vend, s.dias, s.bajo, s.alto, s.oro as oro_t, s.vend as vend_t,
           case when d.pmin <= s.bajo + (s.alto - s.bajo) * 0.25 then 'B'
                when d.pmin >= s.bajo + (s.alto - s.bajo) * 0.75 then 'A' end as estado
    from d join s using (casa, item)
    where s.alto >= s.bajo * 1.25
  ), g as (
    -- una fila por casa y objeto; los ciclos se cuentan como apariciones de "BA" en la cadena de estados por fecha
    select casa, item, min(dias) as dias, min(bajo) as bajo, min(alto) as alto, min(oro_t) as oro_t, min(vend_t) as vend_t,
           coalesce(string_agg(estado, '' order by fecha) filter (where estado is not null), '') as estados,
           sum(oro) filter (where estado = 'A') as oro_a, sum(vend) filter (where estado = 'A') as vend_a,
           count(*) filter (where estado = 'A') as dias_a,
           array_agg(pmin order by fecha) as serie, max(fecha) as ultimo_dia
    from e group by 1, 2
  ), f as (
    select g.*, ((length(estados) - length(replace(estados, 'BA', ''))) / 2)::int as ciclos,
           -- la venta en días altos se limita al precio alto: una venta suelta carísima no debe inflar el beneficio
           least(oro_a / nullif(vend_a, 0), alto) as venta_a,
           case when casa = 113 then 0.95 else 0.85 end as cobro
    from g
  )
  select f.casa, f.item, f.dias, f.ciclos, round(f.bajo)::int, round(f.alto)::int,
         least(round(f.oro_t / f.vend_t), 2000000000)::int, (f.vend_t::real / f.dias),
         round(f.venta_a)::int, (f.vend_a::real / f.dias_a), f.serie[array_upper(f.serie, 1)], f.ultimo_dia, f.serie
  from f
  where f.ciclos >= 2 and f.vend_a > 0 and f.venta_a * f.cobro > f.bajo
  order by (f.venta_a * f.cobro - f.bajo) * (f.vend_a::float / f.dias_a) * (f.ciclos - 1) desc
  limit 2000;
$$;
revoke all on function public.web_rebotes(integer, integer) from public, anon;
grant execute on function public.web_rebotes(integer, integer) to authenticated;
