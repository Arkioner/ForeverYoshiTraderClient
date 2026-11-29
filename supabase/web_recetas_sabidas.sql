-- Recetas que cada personaje tiene aprendidas (las sube el addon con la clave personal).
-- La función `subir` sustituye la lista entera de cada personaje cuando llega una más nueva.
create table if not exists public.receta_sabida (
  usuario uuid not null references auth.users(id) on delete cascade,
  pj      text not null,
  hechizo integer not null,
  t       timestamptz not null,
  primary key (usuario, pj, hechizo)
);
alter table public.receta_sabida enable row level security;
drop policy if exists propios on public.receta_sabida;
create policy propios on public.receta_sabida for select to authenticated using (usuario = auth.uid());
revoke all on public.receta_sabida from anon, authenticated;
grant select on public.receta_sabida to authenticated;
drop trigger if exists receta_sabida_filtrar_oculto on public.receta_sabida;
create trigger receta_sabida_filtrar_oculto before insert on public.receta_sabida for each row execute function public.buzon_filtrar_oculto();
