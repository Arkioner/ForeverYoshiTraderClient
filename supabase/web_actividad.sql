-- Actividad: quién sube datos desde el juego. Solo la ven los administradores (fyt.admin).
create table if not exists fyt.admin (usuario uuid primary key references auth.users (id) on delete cascade);
insert into fyt.admin select id from auth.users order by created_at limit 1 on conflict do nothing;

create or replace function public.web_actividad()
returns table (usuario text, subidas bigint, primera timestamptz, ultima timestamptz, envios bigint, nuevos bigint, subidas_24h bigint, nuevos_24h bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from fyt.admin a where a.usuario = auth.uid()) then
    raise exception 'solo administradores' using errcode = '42501';
  end if;
  return query
  select s.usuario, count(*), min(s.en), max(s.en), coalesce(sum(s.envios), 0)::bigint, coalesce(sum(s.nuevos), 0)::bigint,
         count(*) filter (where s.en > now() - interval '24 hours'),
         coalesce(sum(s.nuevos) filter (where s.en > now() - interval '24 hours'), 0)::bigint
  from public.subidas s group by s.usuario order by max(s.en) desc;
end $$;
create or replace function public.web_soy_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from fyt.admin a where a.usuario = auth.uid());
$$;
revoke all on function public.web_actividad(), public.web_soy_admin() from public, anon;
grant execute on function public.web_actividad(), public.web_soy_admin() to authenticated;
