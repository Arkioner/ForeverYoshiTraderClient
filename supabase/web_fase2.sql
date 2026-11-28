-- Fase 2: órdenes de compra/venta. Cada usuario solo ve y toca las suyas (RLS por auth.uid()).
-- El addon las recibe a través de descargar.ps1, que llama a ordenes_addon(clave) con la clave publicable
-- y una clave de addon que el usuario genera en la web (se guarda solo su hash).

create table if not exists public.orden (
  id bigint generated always as identity primary key,
  usuario uuid not null default auth.uid() references auth.users (id) on delete cascade,
  creada timestamptz not null default now(),
  item int not null,
  casa smallint not null check (casa in (113, 116)),
  lado text not null check (lado in ('comprar', 'vender')),
  precio bigint not null check (precio > 0),          -- comprar: máximo por unidad; vender: mínimo por unidad (cobre)
  cantidad int not null check (cantidad between 1 and 100000),
  oro_max bigint check (oro_max is null or oro_max > 0), -- tope total en cobre (compras)
  caduca timestamptz not null default now() + interval '2 days',
  estado text not null default 'activa' check (estado in ('activa', 'hecha', 'cancelada')),
  hecha int not null default 0 check (hecha >= 0),
  nota text check (char_length(nota) <= 200),
  precio_ref bigint,          -- precio mínimo de la casa al crear la orden (para avisar si el mercado se ha movido)
  t_ref timestamptz,          -- hora de la foto en la que se basó
  check (caduca <= creada + interval '14 days')
);
create index if not exists orden_usuario on public.orden (usuario, estado);
alter table public.orden enable row level security;
drop policy if exists propias_leer on public.orden;
drop policy if exists propias_crear on public.orden;
drop policy if exists propias_cambiar on public.orden;
drop policy if exists propias_borrar on public.orden;
create policy propias_leer on public.orden for select to authenticated using (usuario = auth.uid());
create policy propias_crear on public.orden for insert to authenticated with check (usuario = auth.uid());
create policy propias_cambiar on public.orden for update to authenticated using (usuario = auth.uid()) with check (usuario = auth.uid());
create policy propias_borrar on public.orden for delete to authenticated using (usuario = auth.uid());
revoke all on public.orden from anon;
grant select, insert, update, delete on public.orden to authenticated;

-- Clave del addon: una por usuario, se guarda el hash
create table if not exists fyt.clave_addon (
  usuario uuid primary key references auth.users (id) on delete cascade,
  hash text not null,
  creada timestamptz not null default now(),
  usada timestamptz
);

create or replace function public.nueva_clave_addon() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare u uuid := auth.uid(); k text;
begin
  if u is null then raise exception 'hay que iniciar sesión'; end if;
  k := encode(gen_random_bytes(24), 'hex');
  insert into fyt.clave_addon (usuario, hash) values (u, encode(digest(k, 'sha256'), 'hex'))
  on conflict (usuario) do update set hash = excluded.hash, creada = now(), usada = null;
  return k;
end $$;
revoke all on function public.nueva_clave_addon() from public, anon;
grant execute on function public.nueva_clave_addon() to authenticated;

create or replace function public.estado_clave_addon() returns table (creada timestamptz, usada timestamptz)
language sql stable security definer set search_path = public as $$
  select creada, usada from fyt.clave_addon where usuario = auth.uid();
$$;
revoke all on function public.estado_clave_addon() from public, anon;
grant execute on function public.estado_clave_addon() to authenticated;

-- Lo que baja descargar.ps1: un Lua con las órdenes activas no caducadas del dueño de la clave
create or replace function public.ordenes_addon(p_clave text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare u uuid; cuerpo text;
begin
  select usuario into u from fyt.clave_addon where hash = encode(digest(coalesce(p_clave, ''), 'sha256'), 'hex');
  if u is null then raise exception 'clave no válida'; end if;
  update fyt.clave_addon set usada = now() where usuario = u;
  select string_agg(format('{id=%s,item=%s,casa=%s,lado=%L,precio=%s,cantidad=%s,hecha=%s,oro_max=%s,caduca=%s,creada=%s,precio_ref=%s,t_ref=%s,nombre=%L}',
           o.id, o.item, o.casa, o.lado, o.precio, o.cantidad, o.hecha, coalesce(o.oro_max::text, 'nil'),
           extract(epoch from o.caduca)::bigint, extract(epoch from o.creada)::bigint,
           coalesce(o.precio_ref::text, 'nil'), coalesce(extract(epoch from o.t_ref)::bigint::text, 'nil'),
           coalesce(ob.nombre, '')), ',' order by o.casa, o.lado, o.id)
    into cuerpo
  from public.orden o left join public.objeto ob on ob.id = o.item
  where o.usuario = u and o.estado = 'activa' and o.caduca > now() and o.hecha < o.cantidad;
  return concat_ws(E'\n',
    '-- Generado en Supabase (ordenes_addon). No editar a mano.',
    format('ForeverYoshiTraderOrdenes = {generado=%s,ordenes={%s}}', extract(epoch from now())::bigint, coalesce(cuerpo, ''))) || E'\n';
end $$;
revoke all on function public.ordenes_addon(text) from public;
grant execute on function public.ordenes_addon(text) to anon, authenticated;
