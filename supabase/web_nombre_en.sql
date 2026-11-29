-- Nombre en inglés de cada objeto (para cambiar el idioma de la web).
alter table public.objeto add column if not exists nombre_en text;
alter table public.objeto add column if not exists intento_en timestamptz;

create or replace function fyt.rellenar_nombres_en(p_n integer default 100)
returns integer language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare it int; r extensions.http_response; tok text; hechos int := 0;
begin
  if not pg_try_advisory_xact_lock(hashtext('fyt.rellenar_nombres_en')) then return -1; end if;
  perform set_config('http.timeout_msec', '15000', true);
  tok := fyt.token();
  for it in
    select o.id from public.objeto o
    where o.estado = 200 and o.nombre_en is null
      and (o.intento_en is null or o.intento_en < now() - interval '1 day')
    limit p_n
  loop
    begin
      select * into r from extensions.http(('GET',
        'https://eu.api.blizzard.com/data/wow/item/' || it || '?namespace=static-forever-eu&locale=en_US',
        array[extensions.http_header('Authorization', 'Bearer ' || tok)], null, null)::extensions.http_request);
      if r.status = 404 then
        select * into r from extensions.http(('GET',
          'https://eu.api.blizzard.com/data/wow/item/' || it || '?namespace=static-classic1x-eu&locale=en_US',
          array[extensions.http_header('Authorization', 'Bearer ' || tok)], null, null)::extensions.http_request);
      end if;
      if r.status = 401 then delete from fyt.cache where clave = 'token'; exit; end if;
      update public.objeto set nombre_en = case when r.status = 200 then (r.content::jsonb)->>'name' end, intento_en = now() where id = it;
      hechos := hechos + 1;
    exception when others then
      update public.objeto set intento_en = now() where id = it;
    end;
  end loop;
  return hechos;
end $$;
revoke all on function fyt.rellenar_nombres_en(integer) from public, anon, authenticated;
