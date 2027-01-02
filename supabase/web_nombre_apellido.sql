-- Personajes con nombre y apellido (addon 0.10.36). La clave pasa de "Nombre-Reino" a "Nombre Apellido-Reino", porque
-- dos personajes pueden compartir nombre. Ejecutar antes de instalar el addon 0.10.36. Es idempotente.
-- Al llegar filas con la clave nueva, las que ya estaban con la corta pasan a ella (no se duplican). Una corta que
-- llega tarde (un movimiento que el addon aún no sabe de quién es) no pisa a la que ya tiene apellido.

-- "Ana Uno-Reino" -> "Ana-Reino"; una clave corta se devuelve igual. El reino (puede ser vacío) va tras el último guion.
create or replace function public.pj_corto(p_pj text) returns text
language sql immutable parallel safe as $$ select regexp_replace(p_pj, '^(\S+)\s.*(-[^-]*)$', '\1\2') $$;

-- Movimientos. Se dispara después de buzon_normalizar (orden alfabético), con n y dinero ya calculados.
create or replace function public.buzon_pj_apellido() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v_id bigint; v_pj text; corto text := public.pj_corto(new.pj); margen interval;
begin
  -- los correos llevan una hora estimada (mismo margen que buzon_normalizar); el resto, la hora exacta
  margen := case when new.tipo in ('vendida', 'comprada', 'caducada', 'cancelada') then interval '60 seconds' else interval '0' end;
  if exists (select 1 from public.buzon b where b.usuario = new.usuario and b.pj = new.pj and b.t = new.t and b.tipo = new.tipo
             and b.nombre = new.nombre and b.n = new.n and b.dinero = new.dinero) then
    return new;   -- ya está: que lo resuelva la clave primaria, como siempre
  end if;
  select b.id, b.pj into v_id, v_pj from public.buzon b
   where b.usuario = new.usuario and b.t between new.t - margen and new.t + margen and b.pj <> new.pj
     and b.tipo = new.tipo and b.nombre = new.nombre and b.n = new.n and b.dinero = new.dinero
     and public.pj_corto(b.pj) = corto
     and (new.pj = corto or b.pj = corto or b.t = new.t)
   order by (b.pj = corto) desc, abs(extract(epoch from b.t - new.t)) limit 1;
  if v_id is null then return new; end if;
  if new.pj <> corto then update public.buzon set pj = new.pj where id = v_id; end if;
  return null;
end $$;
revoke all on function public.buzon_pj_apellido() from public, anon, authenticated;
drop trigger if exists buzon_pj_apellido on public.buzon;
create trigger buzon_pj_apellido before insert on public.buzon for each row execute function public.buzon_pj_apellido();

-- Existencias, recetas y habilidades: son fotos enteras por personaje; la de apellido retira la corta.
create or replace function public.quitar_pj_corto() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  execute format('delete from public.%I x using (select distinct usuario, public.pj_corto(pj) corto from nuevas where pj <> public.pj_corto(pj)) n
                  where x.usuario = n.usuario and x.pj = n.corto', tg_table_name);
  -- y una corta que llega tarde (fichero de un addon anterior) no se suma a la que ya tiene apellido
  execute format('delete from public.%I x using (select distinct usuario, pj from nuevas where pj = public.pj_corto(pj)) n
                  where x.usuario = n.usuario and x.pj = n.pj and exists (select 1 from public.%I y
                    where y.usuario = n.usuario and y.pj <> n.pj and public.pj_corto(y.pj) = n.pj)', tg_table_name, tg_table_name);
  return null;
end $$;
revoke all on function public.quitar_pj_corto() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['inventario', 'receta_sabida', 'habilidad'] loop
    execute format('drop trigger if exists quitar_pj_corto on public.%I', t);
    execute format('create trigger quitar_pj_corto after insert on public.%I referencing new table as nuevas
                    for each statement execute function public.quitar_pj_corto()', t);
  end loop;
end $$;

-- Pasa TODO lo guardado de una clave a otra (también lo de hace más de 35 días, que el addon ya no reenvía). Para un
-- personaje cuyo nombre corto no se repite: select fyt.renombrar_pj('<usuario>', 'Ana-', 'Ana Uno-');
create or replace function fyt.renombrar_pj(p_usuario uuid, p_de text, p_a text) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  if p_de = p_a then return 0; end if;
  delete from public.buzon b using public.buzon c
   where b.usuario = p_usuario and b.pj = p_de and c.usuario = p_usuario and c.pj = p_a and c.t = b.t and c.tipo = b.tipo
     and c.nombre = b.nombre and c.n = b.n and c.dinero = b.dinero;
  update public.buzon set pj = p_a where usuario = p_usuario and pj = p_de;
  get diagnostics n = row_count;
  delete from public.inventario where usuario = p_usuario and pj = p_de and exists (select 1 from public.inventario where usuario = p_usuario and pj = p_a);
  update public.inventario set pj = p_a where usuario = p_usuario and pj = p_de;
  delete from public.receta_sabida where usuario = p_usuario and pj = p_de and exists (select 1 from public.receta_sabida where usuario = p_usuario and pj = p_a);
  update public.receta_sabida set pj = p_a where usuario = p_usuario and pj = p_de;
  delete from public.habilidad where usuario = p_usuario and pj = p_de and exists (select 1 from public.habilidad where usuario = p_usuario and pj = p_a);
  update public.habilidad set pj = p_a where usuario = p_usuario and pj = p_de;
  insert into public.buzon_oculto (usuario, pj) select p_usuario, p_a from public.buzon_oculto where usuario = p_usuario and pj = p_de on conflict do nothing;
  delete from public.buzon_oculto where usuario = p_usuario and pj = p_de;
  return n;
end $$;
revoke all on function fyt.renombrar_pj(uuid, text, text) from public, anon, authenticated;
