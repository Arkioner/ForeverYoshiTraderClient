-- Nota compartida por objeto: para qué se compra (p. ej. "lo piden los mercaderes de Forever para X").
-- La ven y la pueden editar todas las cuentas con acceso (grupo pequeño de confianza).
create table if not exists public.nota_item (
  item  integer primary key,
  nota  text not null check (char_length(nota) between 1 and 500),
  autor uuid not null default auth.uid() references auth.users(id) on delete cascade,
  t     timestamptz not null default now()
);
alter table public.nota_item enable row level security;
drop policy if exists leer on public.nota_item;
create policy leer on public.nota_item for select to authenticated using (true);
drop policy if exists escribir on public.nota_item;
create policy escribir on public.nota_item for all to authenticated using (true) with check (autor = auth.uid());
revoke all on public.nota_item from anon;
grant select, insert, update, delete on public.nota_item to authenticated;
