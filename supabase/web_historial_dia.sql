-- Historial de un objeto: horas recientes (public.hora) + días ya compactados (public.dia).
-- 1) Se filtra también por tipo para que use la clave (casa, tipo, item, t): pasaba de ~3,5 s a ~10 ms.
-- 2) Las filas de public.dia salen con horas ≈ 24 y t = mediodía (Madrid) de ese día; sin ellas el historial
--    se quedaba en los últimos 3 días, que es lo que se guarda por horas.
create or replace function public.web_historial(p_item integer, p_dias integer default 30)
returns table(casa smallint, t timestamptz, horas real, pub integer, vend integer, cad integer, canc integer, dud integer,
              oro bigint, venta_min integer, venta_max integer, listadas integer, ofertas integer, precio_min integer,
              p25 integer, mediana integer, profundidad integer)
language sql stable security definer set search_path to 'public'
as $$
  select * from (
    select d.casa, ((d.fecha + time '12:00') at time zone 'Europe/Madrid') as t, d.horas, d.pub, d.vend, d.cad, d.canc, d.dud,
           d.oro, d.venta_min, d.venta_max, d.listadas_media, d.ofertas_media, d.precio_min, d.p25_media, d.mediana_media, d.profundidad_media
    from public.dia d
    where d.item = p_item and d.casa in (113, 116) and d.tipo in ('c', 'i')
      and d.fecha > (now() at time zone 'Europe/Madrid')::date - least(greatest(p_dias, 1), 400)
    union all
    select h.casa, h.t, h.horas, h.pub, h.vend, h.cad, h.canc, h.dud, h.oro, h.venta_min, h.venta_max, h.listadas, h.ofertas,
           h.precio_min, h.p25, h.mediana, h.profundidad
    from public.hora h
    where h.item = p_item and h.casa in (113, 116) and h.tipo in ('c', 'i')
      and h.t > now() - make_interval(days => least(greatest(p_dias, 1), 400))
  ) x order by t;
$$;

-- web_libro buscaba por objeto recorriendo las ~400k subastas activas (4–6 s en la instancia nano).
create index concurrently if not exists activa_item on fyt.activa (item);
