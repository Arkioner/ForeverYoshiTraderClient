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
    select d.casa, d.item, d.fecha, d.pmin, d.oro, d.vend,
           case when d.pmin <= s.bajo + (s.alto - s.bajo) * 0.25 then 'B'
                when d.pmin >= s.bajo + (s.alto - s.bajo) * 0.75 then 'A' end as estado
    from d join s using (casa, item)
    where s.alto >= s.bajo * 1.25
  ), c as (
    select casa, item, count(*) filter (where estado = 'A' and previo = 'B')::int as ciclos
    from (select casa, item, estado, lag(estado) over (partition by casa, item order by fecha) as previo
          from e where estado is not null) z
    group by 1, 2
  ), a as (
    select casa, item, sum(oro) filter (where estado = 'A') as oro_a, sum(vend) filter (where estado = 'A') as vend_a,
           count(*) filter (where estado = 'A') as dias_a
    from e group by 1, 2
  ), u as (
    select casa, item, array_agg(pmin order by fecha) as serie, max(fecha) as ultimo_dia,
           (array_agg(pmin order by fecha desc))[1] as ultimo_pmin
    from e group by 1, 2
  )
  select s.casa, s.item, s.dias, c.ciclos, round(s.bajo)::int, round(s.alto)::int,
         round(s.oro / s.vend)::int, (s.vend::real / s.dias),
         round(a.oro_a / a.vend_a)::int, (a.vend_a::real / a.dias_a), u.ultimo_pmin, u.ultimo_dia, u.serie
  from s join c using (casa, item) join u using (casa, item) join a using (casa, item)
  where c.ciclos >= 2 and a.vend_a > 0
    and (a.oro_a / a.vend_a) * (case when s.casa = 113 then 0.95 else 0.85 end) > s.bajo
  order by ((a.oro_a / a.vend_a) * (case when s.casa = 113 then 0.95 else 0.85 end) - s.bajo) * (a.vend_a::float / a.dias_a) desc
  limit 2000;
$$;
revoke all on function public.web_rebotes(integer, integer) from public, anon;
grant execute on function public.web_rebotes(integer, integer) to authenticated;
