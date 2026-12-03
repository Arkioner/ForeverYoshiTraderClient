-- COPIA sin cambios de /mnt/project-files/forever-yoshi-trader/subastas-api/nube/sql/obs_juego.sql
-- Observaciones subidas desde el juego (addon ForeverYoshiTrader_Subida -> script del PC -> función "subir")
create table if not exists public.obs_resumen (
  usuario text not null, casa smallint not null, fuente text not null, t timestamptz not null,
  item int not null, precio_min bigint, cantidad int, ofertas int,
  primary key (casa, fuente, usuario, t, item)
);
create index if not exists obs_resumen_item on public.obs_resumen (casa, item, t);
create table if not exists public.obs_libro_cab (
  usuario text not null, casa smallint not null, tipo char(1) not null, item int not null, t timestamptz not null,
  completo boolean, n int, aplicado boolean default false,
  primary key (casa, item, t, usuario)
);
create table if not exists public.obs_libro (
  usuario text not null, casa smallint not null, tipo char(1) not null, item int not null, t timestamptz not null,
  aid bigint, q int, pu bigint, segs int, banda smallint
);
create index if not exists obs_libro_aid on public.obs_libro (casa, aid);
create index if not exists obs_libro_cab_t on public.obs_libro (casa, item, t);
create table if not exists public.subidas (en timestamptz default now(), usuario text, reino text, envios int, nuevos int, info jsonb);
alter table public.obs_resumen enable row level security;
alter table public.obs_libro_cab enable row level security;
alter table public.obs_libro enable row level security;
alter table public.subidas enable row level security;
revoke all on public.obs_resumen, public.obs_libro_cab, public.obs_libro, public.subidas from anon, authenticated;

alter table fyt.activa add column if not exists visto timestamptz;      -- última vez vista viva en el juego
alter table fyt.activa add column if not exists fin_antes timestamptz;  -- ya no estaba en un detalle completo del juego

-- Aplica los detalles del juego aún no aplicados a las subastas que seguimos
create or replace function public.fyt_aplicar_libros() returns jsonb
language plpgsql security definer set search_path = public as $$
declare vivas int; tiempos int; idas int;
begin
  create temp table cab on commit drop as select * from public.obs_libro_cab where not aplicado;
  -- vista viva: fecha, y si trae segundos restantes, caducidad exacta (±2 min)
  with o as (
    select l.casa, l.aid, max(l.t) t,
           min(l.t + make_interval(secs => l.segs)) filter (where l.segs is not null) fin
    from public.obs_libro l join cab c using (casa, item, t, usuario)
    where l.aid is not null group by 1, 2)
  update fyt.activa a set visto = greatest(a.visto, o.t),
      exp_min = case when o.fin is not null then greatest(a.exp_min, least(a.exp_max, o.fin - interval '2 min')) else greatest(a.exp_min, o.t) end,
      exp_max = case when o.fin is not null then least(a.exp_max, greatest(a.exp_min, o.fin + interval '2 min')) else a.exp_max end
  from o where a.casa = o.casa and a.id = o.aid;
  get diagnostics vivas = row_count;
  -- desaparecida antes de t: no está en un detalle completo de su objeto hecho después de que apareciera
  update fyt.activa a set fin_antes = least(coalesce(a.fin_antes, c.t), c.t)
  from cab c
  where c.completo and a.casa = c.casa and a.item = c.item and a.tipo = c.tipo and a.primera < c.t
    and not exists (select 1 from public.obs_libro l where l.casa = c.casa and l.item = c.item and l.t = c.t
                    and l.usuario = c.usuario and l.aid = a.id);
  get diagnostics idas = row_count;
  update public.obs_libro_cab x set aplicado = true from cab c
   where x.casa = c.casa and x.item = c.item and x.t = c.t and x.usuario = c.usuario;
  return jsonb_build_object('vistas', vivas, 'desaparecidas', idas);
end $$;
revoke all on function public.fyt_aplicar_libros() from public, anon, authenticated;
grant execute on function public.fyt_aplicar_libros() to service_role;
