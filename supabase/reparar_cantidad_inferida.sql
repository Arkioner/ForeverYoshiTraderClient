-- Reparación (2026-12-13): buzon_normalizar deducía las unidades de una venta con n = 1 a partir del depósito
-- (deposito / (0,2 × precio de vendedor)). El depósito también crece con la duración de la subasta, así que una
-- sola unidad puesta a más horas salía como 2, 3... Desde el addon 0.10.22 la cantidad llega bien, y la deducción
-- queda solo para correos anteriores al 2026-11-30 15:30 UTC (web_buzon_tipos.sql).
-- Idempotente. Se aplica después de web_buzon_tipos.sql.

-- 1) Venta confirmada por el usuario: vendió 1 Legionite Bar, no 3.
update public.buzon set n = 1
 where tipo = 'vendida' and nombre = 'Legionite Bar' and t = timestamptz '2026-12-13 00:23:49+00' and n = 3 and deposito = 3000;

-- 2) Informe (no cambia nada): ventas posteriores al corte cuya cantidad coincide con la que habría deducido el
--    trigger. Pueden ser montones reales o unidades infladas; se revisan con el historial del addon.
select b.id, b.pj, b.t, b.nombre, b.n, b.precio, b.deposito, o.vendedor
  from public.buzon b join public.objeto o on o.id = b.item
 where b.tipo = 'vendida' and b.casa = 113 and b.n > 1 and b.deposito > 0 and o.vendedor > 0
   and b.t >= timestamptz '2026-11-30 15:30:00+00'
   and b.n = round(b.deposito / (0.2 * o.vendedor))
 order by b.t;
