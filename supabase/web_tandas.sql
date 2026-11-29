-- Tandas: cada plan fijado en Fabricar se guarda con su previsión para comparar luego con lo que pasó.
create table if not exists public.tanda (
  id      bigint generated always as identity primary key,
  usuario uuid not null default auth.uid() references auth.users(id) on delete cascade,
  creada  timestamptz not null default now(),
  nombre  text not null default '',
  plan    jsonb not null,          -- previsión: recetas, unidades, materiales, inversión y beneficio previstos
  cerrada timestamptz              -- null = abierta (sigue recibiendo operaciones)
);
create index if not exists tanda_usuario on public.tanda (usuario, creada);
alter table public.tanda enable row level security;
drop policy if exists propios on public.tanda;
create policy propios on public.tanda for all to authenticated using (usuario = auth.uid()) with check (usuario = auth.uid());
revoke all on public.tanda from anon;
grant select, insert, update, delete on public.tanda to authenticated;

-- Identificador corto de cada correo del buzón, para poder asignarlo a mano.
alter table public.buzon add column if not exists id bigint generated always as identity;
create unique index if not exists buzon_id on public.buzon (id);

-- Asignaciones hechas a mano (la automática se calcula en la web): tanda null = "no es de ninguna tanda".
create table if not exists public.buzon_tanda (
  usuario  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  buzon_id bigint not null references public.buzon(id) on delete cascade,
  tanda    bigint references public.tanda(id) on delete cascade,
  primary key (usuario, buzon_id)
);
alter table public.buzon_tanda enable row level security;
drop policy if exists propios on public.buzon_tanda;
create policy propios on public.buzon_tanda for all to authenticated using (usuario = auth.uid()) with check (usuario = auth.uid());
revoke all on public.buzon_tanda from anon;
grant select, insert, update, delete on public.buzon_tanda to authenticated;
