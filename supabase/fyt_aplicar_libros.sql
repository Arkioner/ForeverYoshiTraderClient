-- fyt_aplicar_libros (lo llama la función subir tras cada subida; el rol de la API corta a los 8 s).
-- 2026-11-30: tardaba más de 8 s con unas 200 cabeceras pendientes (error 500 en cada subida con libros)
-- y reescribía decenas de miles de filas de fyt.activa en cada llamada aunque no cambiaran, lo que
-- hinchaba activa_pkey. Ahora:
--   * analyze de la tabla temporal para que el planificador sepa cuántas cabeceras hay;
--   * solo se actualizan las filas cuyo valor cambia de verdad;
--   * el "no está en el libro" busca por (casa, aid), que tiene índice, y el cruce con activa usa la clave
--     entera (casa, tipo, id): sin tipo, cada búsqueda recorría el índice entero.
create or replace function public.fyt_aplicar_libros() returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare vivas int; idas int;
begin
  create temp table cab on commit drop as select * from public.obs_libro_cab where not aplicado;
  analyze cab;
  -- vista viva: fecha, y si trae segundos restantes, caducidad exacta (±2 min)
  with o as (
    select l.casa, c.tipo, l.aid, max(l.t) t,
           min(l.t + make_interval(secs => l.segs)) filter (where l.segs is not null) fin
    from public.obs_libro l join cab c using (casa, item, t, usuario)
    where l.aid is not null group by 1, 2, 3),
  n as (
    select a.casa, a.tipo, a.id, greatest(a.visto, o.t) visto,
      case when o.fin is not null then greatest(a.exp_min, least(a.exp_max, o.fin - interval '2 min')) else greatest(a.exp_min, o.t) end exp_min,
      case when o.fin is not null then least(a.exp_max, greatest(a.exp_min, o.fin + interval '2 min')) else a.exp_max end exp_max
    from fyt.activa a join o on a.casa = o.casa and a.tipo = o.tipo and a.id = o.aid)
  update fyt.activa a set visto = n.visto, exp_min = n.exp_min, exp_max = n.exp_max
  from n where a.casa = n.casa and a.tipo = n.tipo and a.id = n.id
    and (a.visto is distinct from n.visto or a.exp_min is distinct from n.exp_min or a.exp_max is distinct from n.exp_max);
  get diagnostics vivas = row_count;
  -- desaparecida antes de t: no está en un detalle completo de su objeto hecho después de que apareciera
  update fyt.activa a set fin_antes = c.t
  from cab c
  where c.completo and a.casa = c.casa and a.item = c.item and a.tipo = c.tipo and a.primera < c.t
    and (a.fin_antes is null or a.fin_antes > c.t)
    and not exists (select 1 from public.obs_libro l where l.casa = c.casa and l.aid = a.id
                    and l.item = c.item and l.t = c.t and l.usuario = c.usuario);
  get diagnostics idas = row_count;
  update public.obs_libro_cab x set aplicado = true from cab c
   where x.casa = c.casa and x.item = c.item and x.t = c.t and x.usuario = c.usuario;
  return jsonb_build_object('vistas', vivas, 'desaparecidas', idas);
end $function$;
