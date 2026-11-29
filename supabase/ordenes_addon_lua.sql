-- Cadenas para Lua: %L de Postgres genera 'O''Brien' (dos cadenas en Lua) y rompía todo Ordenes.lua.
create or replace function fyt.lua_texto(s text) returns text language sql immutable as $f$
  select case when s is null then null else '"' || replace(replace(replace(replace(s, E'\\', E'\\\\'), '"', E'\\"'), E'\n', E'\\n'), E'\r', '') || '"' end
$f$;
CREATE OR REPLACE FUNCTION public.ordenes_addon(p_clave text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare u uuid; cuerpo text;
begin
  select usuario into u from fyt.clave_addon where hash = encode(digest(coalesce(p_clave, ''), 'sha256'), 'hex');
  if u is null then raise exception 'clave no válida'; end if;
  update fyt.clave_addon set usada = now() where usuario = u;
  select string_agg(format('{id=%s,item=%s,casa=%s,lado=%s,precio=%s,cantidad=%s,hecha=%s,oro_max=%s,caduca=%s,creada=%s,precio_ref=%s,t_ref=%s,nombre=%s}',
           o.id, o.item, o.casa, fyt.lua_texto(o.lado), o.precio, o.cantidad, o.hecha, coalesce(o.oro_max::text, 'nil'),
           extract(epoch from o.caduca)::bigint, extract(epoch from o.creada)::bigint,
           coalesce(o.precio_ref::text, 'nil'), coalesce(extract(epoch from o.t_ref)::bigint::text, 'nil'),
           coalesce(fyt.lua_texto(nullif(coalesce(ob.nombre_en, ob.nombre), '')), 'nil')), ',' order by o.casa, o.lado, o.id)
    into cuerpo
  from public.orden o left join public.objeto ob on ob.id = o.item
  where o.usuario = u and o.estado = 'activa' and o.caduca > now() and o.hecha < o.cantidad;
  return concat_ws(E'\n',
    '-- Generado en Supabase (ordenes_addon). No editar a mano.',
    format('ForeverYoshiTraderOrdenes = {generado=%s,ordenes={%s}}', extract(epoch from now())::bigint, coalesce(cuerpo, ''))) || E'\n';
end $function$
;
