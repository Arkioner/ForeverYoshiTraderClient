-- Movimientos de subasta leídos del buzón por el addon (vendida, comprada, caducada, cancelada).
-- Los sube la función `subir` con la clave del addon de cada usuario; la web solo los lee.
create table if not exists public.buzon (
  usuario   uuid not null references auth.users(id) on delete cascade,
  pj        text not null,
  t         timestamptz not null,
  tipo      text not null check (tipo in ('vendida','comprada','caducada','cancelada')),
  nombre    text not null,
  n         integer not null default 1,
  dinero    bigint not null default 0,   -- cobre que llegó en el correo (venta) o que se pagó (compra)
  item      integer,
  casa      smallint,
  precio    bigint,                      -- precio de venta/compra del lote
  deposito  bigint,                      -- solo en vendidas: depósito devuelto
  comision  bigint,                      -- solo en vendidas: comisión de la casa
  subido    timestamptz not null default now(),
  primary key (usuario, pj, t, tipo, nombre, n, dinero)
);
create index if not exists buzon_usuario_t on public.buzon (usuario, t);
alter table public.buzon enable row level security;
drop policy if exists propios on public.buzon;
create policy propios on public.buzon for select to authenticated using (usuario = auth.uid());
revoke all on public.buzon from anon, authenticated;
grant select on public.buzon to authenticated;

create or replace function public.usuario_de_clave(p_clave text)
returns uuid language sql stable security definer set search_path to 'public', 'extensions' as $$
  select c.usuario from fyt.clave_addon c
  where c.hash = encode(digest(coalesce(p_clave, ''), 'sha256'), 'hex');
$$;
revoke all on function public.usuario_de_clave(text) from public, anon, authenticated;
grant execute on function public.usuario_de_clave(text) to service_role;

-- Normaliza cada correo al guardarlo:
--  * vendida: el dinero del correo pasa a 0 al cobrarlo, así que se calcula (precio + depósito - comisión);
--    así el mismo correo leído antes y después de cobrar no se cuenta dos veces.
--  * rellena el id del objeto por nombre (español o inglés) si falta.
--  * Horda (113): el depósito es el 20 % del precio de vendedor por unidad. Con eso se deduce cuántas
--    unidades llevaba un lote vendido (el correo no lo dice) y el depósito perdido de caducadas/canceladas.
create or replace function public.buzon_normalizar() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v bigint; k numeric;
begin
  if new.item is null then
    select o.id into new.item from public.objeto o where o.nombre = new.nombre or o.nombre_en = new.nombre order by o.id limit 1;
  end if;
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
drop trigger if exists buzon_normalizar on public.buzon;
create trigger buzon_normalizar before insert on public.buzon for each row execute function public.buzon_normalizar();

-- Personajes que el usuario no quiere ver en su balance (p. ej. borrados): sus correos no se guardan.
create table if not exists public.buzon_oculto (
  usuario uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pj text not null,
  primary key (usuario, pj)
);
alter table public.buzon_oculto enable row level security;
drop policy if exists propios on public.buzon_oculto;
create policy propios on public.buzon_oculto for all to authenticated using (usuario = auth.uid()) with check (usuario = auth.uid());
revoke all on public.buzon_oculto from anon;
grant select, insert, delete on public.buzon_oculto to authenticated;

-- Oculta un personaje y borra lo que ya había llegado de él.
create or replace function public.web_ocultar_pj(p_pj text) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  if auth.uid() is null then raise exception 'sin sesión'; end if;
  insert into public.buzon_oculto (usuario, pj) values (auth.uid(), p_pj) on conflict do nothing;
  delete from public.buzon where usuario = auth.uid() and pj = p_pj;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.web_ocultar_pj(text) from public, anon;
grant execute on function public.web_ocultar_pj(text) to authenticated;

create or replace function public.buzon_filtrar_oculto() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if exists (select 1 from public.buzon_oculto o where o.usuario = new.usuario and o.pj = new.pj) then return null; end if;
  return new;
end $$;
drop trigger if exists buzon_a_filtrar_oculto on public.buzon;
create trigger buzon_a_filtrar_oculto before insert on public.buzon for each row execute function public.buzon_filtrar_oculto();

-- Ventas y compras a vendedores (NPC): no pasan por el buzón; el addon las apunta al cerrar la ventana
-- del vendedor (una fila por objeto y visita). No se les aplica el filtro de duplicados de 60 s.
alter table public.buzon drop constraint if exists buzon_tipo_check;
alter table public.buzon add constraint buzon_tipo_check
  check (tipo in ('vendida', 'comprada', 'caducada', 'cancelada', 'vendedor_venta', 'vendedor_compra'));

create or replace function public.buzon_normalizar() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v bigint; k numeric;
begin
  if new.item is null then
    select o.id into new.item from public.objeto o where o.nombre = new.nombre or o.nombre_en = new.nombre order by o.id limit 1;
  end if;
  if new.tipo in ('vendedor_venta', 'vendedor_compra') then return new; end if;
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
