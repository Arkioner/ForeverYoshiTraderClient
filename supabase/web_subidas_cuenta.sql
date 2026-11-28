-- Subidas ligadas a la cuenta de la web: la función edge "subir" resuelve la clave del addon a un email.
alter table public.subidas add column if not exists cuenta text;

create or replace function public.cuenta_de_clave(p_clave text) returns text
language sql stable security definer set search_path = public, extensions as $$
  select u.email::text from fyt.clave_addon c join auth.users u on u.id = c.usuario
  where c.hash = encode(digest(coalesce(p_clave, ''), 'sha256'), 'hex');
$$;
revoke all on function public.cuenta_de_clave(text) from public, anon, authenticated;
grant execute on function public.cuenta_de_clave(text) to service_role;

drop function if exists public.web_actividad();
create function public.web_actividad()
returns table (usuario text, cuenta text, subidas bigint, primera timestamptz, ultima timestamptz, envios bigint, nuevos bigint, subidas_24h bigint, nuevos_24h bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from fyt.admin a where a.usuario = auth.uid()) then
    raise exception 'solo administradores' using errcode = '42501';
  end if;
  return query
  select s.usuario, s.cuenta, count(*), min(s.en), max(s.en), coalesce(sum(s.envios), 0)::bigint, coalesce(sum(s.nuevos), 0)::bigint,
         count(*) filter (where s.en > now() - interval '24 hours'),
         coalesce(sum(s.nuevos) filter (where s.en > now() - interval '24 hours'), 0)::bigint
  from public.subidas s group by s.usuario, s.cuenta order by max(s.en) desc;
end $$;
revoke all on function public.web_actividad() from public, anon;
grant execute on function public.web_actividad() to authenticated;
