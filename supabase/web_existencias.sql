-- 1. Recalcular ya los precios vistos en el juego (botón "Actualizar precios ahora").
create table if not exists fyt.limite (clave text primary key, t timestamptz not null);
create or replace function public.web_refrescar_precios() returns text
language plpgsql security definer set search_path to 'public' as $$
declare ult timestamptz;
begin
  if auth.uid() is null then raise exception 'sin sesión'; end if;
  if not pg_try_advisory_xact_lock(hashtext('web_refrescar_precios')) then return 'en curso'; end if;
  select t into ult from fyt.limite where clave = 'precio_juego';
  if ult is not null and ult > now() - interval '30 seconds' then return 'reciente'; end if;
  insert into fyt.limite values ('precio_juego', now()) on conflict (clave) do update set t = excluded.t;
  perform fyt.refrescar_precio_juego();
  return 'ok';
end $$;
revoke all on function public.web_refrescar_precios() from public, anon;
grant execute on function public.web_refrescar_precios() to authenticated;

-- 2. Existencias de cada personaje (bolsas, banco, correo), subidas por el addon con la clave personal.
--    La función `subir` sustituye cada (usuario, pj, sitio) entero cuando llega una foto más nueva.
create table if not exists public.inventario (
  usuario uuid not null references auth.users(id) on delete cascade,
  pj      text not null,
  sitio   text not null check (sitio in ('bolsas', 'banco', 'correo')),
  item    integer not null,
  n       integer not null check (n > 0),
  t       timestamptz not null,           -- cuándo se miró ese sitio en el juego
  primary key (usuario, pj, sitio, item)
);
alter table public.inventario enable row level security;
drop policy if exists propios on public.inventario;
create policy propios on public.inventario for select to authenticated using (usuario = auth.uid());
revoke all on public.inventario from anon, authenticated;
grant select on public.inventario to authenticated;
drop trigger if exists inventario_filtrar_oculto on public.inventario;
create trigger inventario_filtrar_oculto before insert on public.inventario for each row execute function public.buzon_filtrar_oculto();

-- Ocultar un personaje también borra sus existencias.
create or replace function public.web_ocultar_pj(p_pj text) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  if auth.uid() is null then raise exception 'sin sesión'; end if;
  insert into public.buzon_oculto (usuario, pj) values (auth.uid(), p_pj) on conflict do nothing;
  delete from public.inventario where usuario = auth.uid() and pj = p_pj;
  delete from public.buzon where usuario = auth.uid() and pj = p_pj;
  get diagnostics n = row_count;
  return n;
end $$;

-- 3. Libro de ofertas actual de unos pocos objetos (los materiales de un plan): cuántas unidades hay a cada
--    precio en la última foto procesada. Sirve para saber cuánto cuesta de verdad comprar N unidades.
create or replace function public.web_libro(p_items integer[]) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'fotos', (select jsonb_object_agg(casa, t) from (select casa, max(t) t from fyt.fuente where casa in (113, 116) group by casa) f),
    'libro', coalesce((select jsonb_agg(jsonb_build_array(casa, item, pu, q) order by casa, item, pu)
              from (select a.casa, a.item, a.pu, sum(a.q) q from fyt.activa a
                    where a.casa in (113, 116) and a.item = any(p_items[1:200]) and a.pu > 0
                    group by 1, 2, 3) x), '[]'::jsonb));
$$;
revoke all on function public.web_libro(integer[]) from public, anon;
grant execute on function public.web_libro(integer[]) to authenticated;
