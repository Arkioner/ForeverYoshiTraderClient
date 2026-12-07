-- Nivel de habilidad de cada profesión de cada personaje (lo sube el addon con la clave personal).
-- La función `subir` sustituye las filas de cada (usuario, pj) cuando llega una foto más nueva.
-- Sin políticas de insert/update/delete: escribe la función con la service key.
create table if not exists public.habilidad (
  usuario uuid not null references auth.users(id) on delete cascade,
  pj      text not null,
  linea   integer not null,   -- skill line de la profesión (171 alquimia, 165 peletería, 185 cocina, 129 primeros auxilios...)
  nivel   integer not null,
  maximo  integer,
  t       timestamptz not null,
  primary key (usuario, pj, linea)
);
-- Nivel del personaje (para saber si ya puede aprender el siguiente rango de la profesión)
alter table public.habilidad add column if not exists nivel_pj integer;
alter table public.habilidad enable row level security;
drop policy if exists propios on public.habilidad;
create policy propios on public.habilidad for select to authenticated using (usuario = auth.uid());
drop policy if exists lector on public.habilidad;
create policy lector on public.habilidad for select to authenticated using (public.es_lector());
revoke all on public.habilidad from anon, authenticated;
grant select on public.habilidad to authenticated;
