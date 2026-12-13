-- Tipos nuevos en public.buzon (addon 0.10.15, Botin.lua) para el balance de caja diario:
--   botin_oro   cobre looteado (una fila por personaje y hora; n = 1)
--   mision_oro  oro de recompensa de una misión (una fila por misión; nombre = título)
--   reparacion  coste de reparar (una fila por reparación)
--   entrenador  gasto en el entrenador (una fila por pago)
--   drop        objetos de botín de criaturas, "gratis" (una fila por objeto, personaje y hora; dinero = 0)
--   recolecta   objetos de recolección/pesca, "gratis" (idem)
-- Ejecutar en el SQL editor. Es idempotente.

-- 1) CHECK del tipo: se quitan los checks de public.buzon que mencionan "tipo" (el nombre habitual es
--    buzon_tipo_check, pero se busca por si cambió) y se crea de nuevo con la lista completa.
do $$
declare r record;
begin
  for r in
    select c.conname from pg_constraint c
    where c.conrelid = 'public.buzon'::regclass and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%tipo%'
  loop
    execute format('alter table public.buzon drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.buzon drop constraint if exists buzon_tipo_check;
alter table public.buzon add constraint buzon_tipo_check
  check (tipo in ('vendida', 'comprada', 'caducada', 'cancelada', 'vendedor_venta', 'vendedor_compra',
                  'botin_oro', 'mision_oro', 'reparacion', 'entrenador', 'drop', 'recolecta'));

-- 2) Trigger: los tipos nuevos no pasan por la deducción de unidades/depósitos ni por el filtro de duplicados
--    de 60 s (cada fila es un acumulado o un evento distinto; la clave primaria ya evita reenvíos).
--    Los que no son objetos (oro de botín, misión, reparación, entrenador) tampoco buscan el id por nombre:
--    el título de una misión podría coincidir con el de un objeto.
create or replace function public.buzon_normalizar() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v bigint; k numeric;
begin
  if new.tipo in ('botin_oro', 'mision_oro', 'reparacion', 'entrenador') then return new; end if;
  if new.item is null then
    select o.id into new.item from public.objeto o where o.nombre = new.nombre or o.nombre_en = new.nombre order by o.id limit 1;
  end if;
  if new.tipo in ('vendedor_venta', 'vendedor_compra', 'drop', 'recolecta') then return new; end if;
  if new.item is not null then select o.vendedor into v from public.objeto o where o.id = new.item; end if;
  if new.tipo = 'vendida' then
    if new.precio is not null then
      new.dinero := greatest(new.precio + coalesce(new.deposito, 0) - coalesce(new.comision, 0), 0);
    end if;
    if new.casa = 113 and new.n = 1 and v > 0 and new.deposito > 0 and new.t < timestamptz '2026-11-30 15:30:00+00' then
      k := new.deposito / (0.2 * v);
      if k >= 1.5 and abs(k - round(k)) <= greatest(0.02 * k, 0.26) then new.n := round(k); end if;
    end if;
  elsif new.tipo in ('caducada', 'cancelada') then
    if new.deposito is null and new.casa = 113 and v > 0 then new.deposito := round(0.2 * v * new.n); end if;
  end if;
  if exists (select 1 from public.buzon b where b.usuario = new.usuario and b.pj = new.pj and b.tipo = new.tipo
             and b.nombre = new.nombre and b.n = new.n and b.dinero = new.dinero
             and b.t between new.t - interval '60 seconds' and new.t + interval '60 seconds') then
    return null;
  end if;
  return new;
end $$;
