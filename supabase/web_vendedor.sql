-- Objetos que un vendedor (NPC) vende de verdad, confirmados a mano por los usuarios.
-- Blizzard da precio de compra para casi todo, lo venda alguien o no: por eso hace falta esta lista.
create table if not exists public.vendedor_item (
  item int primary key,
  precio bigint not null check (precio > 0),       -- cobre por unidad
  limitado boolean not null default false,         -- existencias limitadas en el vendedor
  nota text check (char_length(nota) <= 200),
  usuario uuid not null default auth.uid() references auth.users (id) on delete cascade,
  creado timestamptz not null default now()
);
alter table public.vendedor_item enable row level security;
drop policy if exists leer on public.vendedor_item;
drop policy if exists crear on public.vendedor_item;
drop policy if exists cambiar on public.vendedor_item;
drop policy if exists borrar on public.vendedor_item;
create policy leer on public.vendedor_item for select to authenticated using (true);
create policy crear on public.vendedor_item for insert to authenticated with check (usuario = auth.uid());
create policy cambiar on public.vendedor_item for update to authenticated using (true) with check (usuario = auth.uid());
create policy borrar on public.vendedor_item for delete to authenticated using (true);
revoke all on public.vendedor_item from anon;
grant select, insert, update, delete on public.vendedor_item to authenticated;
