-- Copia de /mnt/project-files/forever-yoshi-trader/subastas-api/nube/sql/capa2.sql con UN cambio de estructura (la lógica es la misma):
-- fyt.procesar se parte en fyt.procesar_foto (todo el ciclo de vida a partir de una foto ya en la mano; lo usa la
-- Edge Function "ingerir" con las fotos de la caché o del archivo del PC) y fyt.procesar (envoltorio: baja de Blizzard y llama a procesar_foto).
-- En procesar_foto la hora de la foto es p_t (Last-Modified), nunca now(): el único now() de la función original
-- era el respaldo "coalesce(Last-Modified, now())", que queda en el envoltorio. clock_timestamp() solo mide tiempos (t0).
-- Capa 2 en Postgres: Postgres descarga la foto de Blizzard, sigue cada subasta (fyt.activa)
-- y escribe filas por objeto y hora en public.hora. Ver auction-lifecycle en la memoria del proyecto.

create table if not exists fyt.activa (
  casa smallint not null, tipo char(1) not null, id bigint not null,
  item int not null, clave text not null, q int not null, pu bigint,
  banda smallint not null, primera timestamptz not null,
  exp_min timestamptz not null, exp_max timestamptz not null,
  primary key (casa, tipo, id)
);
create table if not exists fyt.fuente (casa smallint, tipo char(1), lm text, t timestamptz, primary key (casa, tipo));
create table if not exists fyt.registro (en timestamptz default now(), casa smallint, tipo char(1), info jsonb);

create or replace function fyt.banda_lo(b smallint) returns interval language sql immutable as
$$ select (array['0 min','30 min','2 hours','12 hours'])[b+1]::interval $$;
create or replace function fyt.banda_hi(b smallint) returns interval language sql immutable as
$$ select (array['30 min','2 hours','12 hours','24 hours'])[b+1]::interval $$;

-- Procesa UNA foto (formato Blizzard {"auctions":[...]}) de una fuente. p_t = hora de la foto (Last-Modified), p_lm = su texto.
-- Idempotente y en orden: una foto con p_t igual o anterior a la última procesada de esa fuente se rechaza sin error.
create or replace function fyt.procesar_foto(p_casa smallint, p_tipo char(1), p_datos jsonb, p_lm text, p_t timestamptz) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  f fyt.fuente; v_lm text := p_lm; v_t timestamptz := p_t; v_comp boolean; v_horas real;
  tol numeric := case when p_tipo = 'c' then 0.98 else 0.90 end; info jsonb;
  t0 timestamptz := clock_timestamp(); pasos jsonb := '{}';
begin
  if p_t is null then raise exception 'procesar_foto: falta p_t'; end if;
  -- una sola foto a la vez por fuente (dos llamadas solapadas de ingerir): la segunda se aparta sin error
  if not pg_try_advisory_xact_lock(hashtextextended('fyt.foto:' || p_casa || p_tipo, 0)) then
    return jsonb_build_object('nuevo', false, 'motivo', 'ocupada');
  end if;
  -- el work_mem por defecto (2 MB) hace que los cruces de 170k subastas vayan a disco
  perform set_config('work_mem', '48MB', true);
  select * into f from fyt.fuente where casa = p_casa and tipo = p_tipo;
  if f.t is not null and v_t <= f.t then
    return jsonb_build_object('nuevo', false, 'motivo', 'foto_repetida_o_antigua', 'lm', p_lm, 't', v_t, 'ultima_t', f.t, 'ultima_lm', f.lm);
  end if;
  v_horas := extract(epoch from (v_t - f.t)) / 3600;
  v_comp := f.t is not null and v_horas > 0 and v_horas <= 3;

  create temp table nueva on commit drop as
  select (a->>'id')::bigint id, (a->'item'->>'id')::int item,
         coalesce((a->>'quantity')::int, 1) q,
         -- precio por unidad; por encima del tope de un integer (214.748 de oro) se trata como "sin precio": las columnas
         -- de precio de public.hora son integer y una sola oferta a precio absurdo hacía fallar la foto entera, y con
         -- ella todas las siguientes de esa fuente (2026-12-16 en 113i, 2026-12-20 en 116i)
         (select case when z.v <= 2147483647 then z.v end
          from (select case when p_tipo = 'c' then (a->>'unit_price')::bigint
                            else (a->>'buyout')::bigint / greatest(coalesce((a->>'quantity')::int, 1), 1) end v) z) pu,
         coalesce(array_position(array['SHORT','MEDIUM','LONG','VERY_LONG'], a->>'time_left') - 1, 2)::smallint banda,
         (a->'item'->>'id') || case when p_tipo = 'i' and (a->'item' ? 'bonus_lists' or a->'item' ? 'modifiers')
           then '|' || coalesce((select string_agg(x, ',' order by x::int) from jsonb_array_elements_text(a->'item'->'bonus_lists') x), '')
                || '|' || coalesce(a->'item'->>'modifiers', '') else '' end clave
  from jsonb_array_elements(p_datos->'auctions') a;
  create index on nueva (id);
  analyze nueva;
  pasos := pasos || jsonb_build_object('descarga', round(extract(epoch from clock_timestamp() - t0)::numeric, 1));

  create temp table mov (item int, pub int default 0, vend int default 0, canc int default 0, cad int default 0, dud int default 0,
    of_pub int default 0, of_vend int default 0, of_canc int default 0, of_cad int default 0, of_dud int default 0,
    oro bigint default 0, venta_min bigint, venta_max bigint) on commit drop;

  if v_comp then
    -- nuevas de esta foto, con índice para la regla de "rebaja" (mismo objeto y cantidad, más barata)
    create temp table nuevas_t on commit drop as
      select n.* from nueva n
      where not exists (select 1 from fyt.activa p where p.casa = p_casa and p.tipo = p_tipo and p.id = n.id);
    create index on nuevas_t (clave, q, pu);
    analyze nuevas_t;
    -- desaparecidas. Van a tablas temporales con ANALYZE: con CTE el planificador estimaba 1 fila
    -- y hacía un bucle anidado de 20k x 40k (varios minutos en la casa Horda)
    create temp table idas on commit drop as
      select p.* from fyt.activa p
      where p.casa = p_casa and p.tipo = p_tipo and not exists (select 1 from nueva n where n.id = p.id);
    analyze idas;
    create temp table sobrevive on commit drop as
      select p.clave, min(p.pu) pmin from fyt.activa p join nueva n using (id)
      where p.casa = p_casa and p.tipo = p_tipo and p.pu is not null group by 1;
    create index on sobrevive (clave);
    analyze sobrevive;
    insert into mov (item, vend, canc, cad, dud, of_vend, of_canc, of_cad, of_dud, oro, venta_min, venta_max)
    with ida as (
      select p.*, (s.pmin is not null and p.pu is not null and s.pmin < p.pu * tol) mas_barata,
        (p_tipo = 'i' and exists (select 1 from nuevas_t x where x.clave = p.clave and x.q = p.q and x.pu < p.pu)) rebaja
      from idas p left join sobrevive s using (clave)),
    cls as (
      select *, case when exp_min >= v_t or (fin_antes is not null and fin_antes <= exp_min) then (case when mas_barata or rebaja then 'canc' else 'vend' end)
                     when exp_max <= v_t or mas_barata then 'cad' else 'dud' end e from ida)
    select item,
      sum(q) filter (where e='vend'), sum(q) filter (where e='canc'), sum(q) filter (where e='cad'), sum(q) filter (where e='dud'),
      count(*) filter (where e='vend'), count(*) filter (where e='canc'), count(*) filter (where e='cad'), count(*) filter (where e='dud'),
      coalesce(sum(q * pu) filter (where e='vend'), 0), min(pu) filter (where e='vend'), max(pu) filter (where e='vend')
    from cls group by item;
    -- compras parciales (commodities)
    insert into mov (item, vend, oro, venta_min, venta_max)
    select p.item, sum(p.q - n.q), sum((p.q - n.q) * coalesce(p.pu, 0)), min(p.pu), max(p.pu)
    from fyt.activa p join nueva n using (id)
    where p.casa = p_casa and p.tipo = p_tipo and n.q < p.q group by p.item;
    -- nuevas
    insert into mov (item, pub, of_pub)
    select n.item, sum(n.q), count(*) from nuevas_t n group by n.item;
  end if;

  pasos := pasos || jsonb_build_object('comparar', round(extract(epoch from clock_timestamp() - t0)::numeric, 1));
  -- filas por objeto: movimiento + foto actual
  insert into public.hora (casa, tipo, item, t, horas, pub, vend, canc, cad, dud, of_pub, of_vend, of_canc, of_cad, of_dud,
                           oro, venta_min, venta_max, listadas, ofertas, precio_min, p25, mediana, profundidad)
  with m as (select item, sum(pub) pub, sum(vend) vend, sum(canc) canc, sum(cad) cad, sum(dud) dud,
                    sum(of_pub) of_pub, sum(of_vend) of_vend, sum(of_canc) of_canc, sum(of_cad) of_cad, sum(of_dud) of_dud,
                    sum(oro) oro, min(venta_min) venta_min, max(venta_max) venta_max from mov group by item),
  c as (select item, q, pu, sum(q) over (partition by item order by pu, id) acum, sum(q) over (partition by item) total,
               min(pu) over (partition by item) pmin from nueva where pu is not null),
  s as (select item, sum(q) listadas, count(*) ofertas from nueva group by item),
  e as (select item, min(pu) precio_min,
               min(pu) filter (where acum * 4 >= total) p25, min(pu) filter (where acum * 2 >= total) mediana,
               sum(q) filter (where pu <= pmin * 1.1) profundidad from c group by item)
  select p_casa, p_tipo, coalesce(s.item, m.item), v_t, case when v_comp then v_horas end,
         coalesce(m.pub,0), coalesce(m.vend,0), coalesce(m.canc,0), coalesce(m.cad,0), coalesce(m.dud,0),
         coalesce(m.of_pub,0), coalesce(m.of_vend,0), coalesce(m.of_canc,0), coalesce(m.of_cad,0), coalesce(m.of_dud,0),
         coalesce(m.oro,0), m.venta_min, m.venta_max,
         coalesce(s.listadas,0), coalesce(s.ofertas,0), e.precio_min, e.p25, e.mediana, coalesce(e.profundidad,0)
  from s full join m using (item) left join e on e.item = coalesce(s.item, m.item)
  -- sin movimiento y con la misma foto que la última fila guardada: no se repite (la fila anterior sigue valiendo)
  where m.item is not null or not exists (
    select 1 from (select h.precio_min, h.listadas, h.ofertas from public.hora h
                   where h.casa = p_casa and h.tipo = p_tipo and h.item = s.item order by h.t desc limit 1) u
    where u.precio_min is not distinct from e.precio_min and u.listadas = s.listadas and u.ofertas = s.ofertas)
  on conflict (casa, tipo, item, t) do nothing;

  pasos := pasos || jsonb_build_object('hora', round(extract(epoch from clock_timestamp() - t0)::numeric, 1));
  -- actualizar subastas activas
  delete from fyt.activa p where p.casa = p_casa and p.tipo = p_tipo and not exists (select 1 from nueva n where n.id = p.id);
  -- solo las que cambian (cantidad, banda o ventana de caducidad): reescribir 170k filas cada hora es lo caro
  update fyt.activa p set q = n.q, banda = n.banda,
      exp_min = greatest(p.exp_min, v_t + fyt.banda_lo(n.banda)), exp_max = least(p.exp_max, v_t + fyt.banda_hi(n.banda))
    from nueva n where p.casa = p_casa and p.tipo = p_tipo and p.id = n.id
      and (p.q <> n.q or p.banda <> n.banda or p.exp_min < v_t + fyt.banda_lo(n.banda) or p.exp_max > v_t + fyt.banda_hi(n.banda));
  insert into fyt.activa (casa, tipo, id, item, clave, q, pu, banda, primera, exp_min, exp_max)
  select p_casa, p_tipo, n.id, n.item, n.clave, n.q, n.pu, n.banda, v_t,
         greatest(case when v_comp then f.t + interval '24 hours' else v_t end, v_t + fyt.banda_lo(n.banda)),
         least(v_t + interval '24 hours', v_t + fyt.banda_hi(n.banda))
  from nueva n on conflict (casa, tipo, id) do nothing;
  update fyt.activa set exp_min = exp_max where casa = p_casa and tipo = p_tipo and exp_min > exp_max;
  pasos := pasos || jsonb_build_object('activa', round(extract(epoch from clock_timestamp() - t0)::numeric, 1));

  insert into fyt.fuente values (p_casa, p_tipo, v_lm, v_t) on conflict (casa, tipo) do update set lm = excluded.lm, t = excluded.t;
  info := jsonb_build_object('nuevo', true, 't', v_t, 'horas', v_horas, 'comparada', v_comp,
    'subastas', (select count(*) from nueva), 'vendidas', (select coalesce(sum(vend),0) from mov), 'seg', pasos);
  insert into fyt.registro (casa, tipo, info) values (p_casa, p_tipo, info);
  return info;
end $$;
revoke all on function fyt.procesar_foto(smallint, char, jsonb, text, timestamptz) from public, anon, authenticated;

-- Modo "directo": baja la foto de Blizzard y la procesa. Alternativa a la ingesta desde la caché (Edge Function "ingerir").
create or replace function fyt.procesar(p_casa smallint, p_tipo char(1)) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  f fyt.fuente; r extensions.http_response; v_lm text; v_t timestamptz;
  url text := 'https://eu.api.blizzard.com/data/wow/ruleset/1/auctions/' || p_casa ||
              case when p_tipo = 'c' then '/commodities' else '' end || '?namespace=dynamic-forever-eu';
begin
  perform set_config('http.timeout_msec', '180000', true);
  select * into f from fyt.fuente where casa = p_casa and tipo = p_tipo;
  select * into r from extensions.http(('GET', url,
      array[extensions.http_header('Authorization', 'Bearer ' || fyt.token())]
      || case when f.lm is not null then array[extensions.http_header('If-Modified-Since', f.lm)] else array[]::extensions.http_header[] end,
      null, null)::extensions.http_request);
  if r.status = 304 then return jsonb_build_object('nuevo', false); end if;
  if r.status = 401 then delete from fyt.cache where clave = 'token'; end if;
  if r.status <> 200 then raise exception 'blizzard %', r.status; end if;
  select value into v_lm from unnest(r.headers) where field ilike 'last-modified';
  v_t := coalesce(v_lm::timestamptz, now());   -- sin Last-Modified: la hora de la descarga es la de la foto
  return fyt.procesar_foto(p_casa, p_tipo, r.content::jsonb, v_lm, v_t);
end $$;
revoke all on function fyt.procesar(smallint, char) from public, anon, authenticated;
