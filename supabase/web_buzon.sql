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
