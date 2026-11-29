-- Objetos nuevos de WoW Forever que Blizzard no describe: los sube el addon (cliente del juego) y la función edge
-- "subir" los pasa por aquí. Solo rellena lo que falta y nunca toca las fichas buenas de Blizzard (estado 200).
-- No ejecutado: aplicar a mano.

create or replace function public.objetos_del_juego(p jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int := 0;
  m int := 0;
begin
  if p is null or jsonb_typeof(p) <> 'array' then
    return 0;
  end if;

  with datos as (
    select (e->>'id')::int as id,
           e->>'nombre' as nombre,
           e->>'nombre_en' as nombre_en,
           e->>'calidad' as calidad,
           e->>'clase' as clase,
           e->>'subclase' as subclase,
           (e->>'nivel')::int as nivel,
           (e->>'nivel_req')::int as nivel_req,
           (e->>'vendedor')::bigint as vendedor,
           (e->>'apilable')::boolean as apilable,
           e->>'icono' as icono
    from jsonb_array_elements(p) as e
    where e->>'id' is not null
  ), ins as (
    insert into public.objeto as o (id, nombre, nombre_en, calidad, clase, subclase, nivel, nivel_req, vendedor, apilable, icono, estado)
    select id, nombre, nombre_en, calidad, clase, subclase, nivel, nivel_req, vendedor, apilable, icono, null
    from datos
    on conflict (id) do update set
      nombre    = coalesce(o.nombre, excluded.nombre),
      nombre_en = coalesce(o.nombre_en, excluded.nombre_en),
      calidad   = coalesce(o.calidad, excluded.calidad),
      clase     = coalesce(o.clase, excluded.clase),
      subclase  = coalesce(o.subclase, excluded.subclase),
      nivel     = coalesce(o.nivel, excluded.nivel),
      nivel_req = coalesce(o.nivel_req, excluded.nivel_req),
      vendedor  = coalesce(o.vendedor, excluded.vendedor),
      apilable  = coalesce(o.apilable, excluded.apilable),
      icono     = coalesce(o.icono, excluded.icono)
    where o.estado is distinct from 200
    returning o.id
  )
  select count(*) into n from ins;

  -- que la web muestre algo en los dos idiomas: copia el nombre que haya al que falte
  update public.objeto o
     set nombre = o.nombre_en
   where o.nombre is null and o.nombre_en is not null
     and o.estado is distinct from 200
     and o.id in (select (e->>'id')::int from jsonb_array_elements(p) as e);
  update public.objeto o
     set nombre_en = o.nombre
   where o.nombre_en is null and o.nombre is not null
     and o.estado is distinct from 200
     and o.id in (select (e->>'id')::int from jsonb_array_elements(p) as e);

  return n;
end;
$$;

revoke all on function public.objetos_del_juego(jsonb) from public;
revoke all on function public.objetos_del_juego(jsonb) from anon;
revoke all on function public.objetos_del_juego(jsonb) from authenticated;
grant execute on function public.objetos_del_juego(jsonb) to service_role;
