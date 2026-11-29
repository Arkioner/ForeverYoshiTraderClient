-- Mejoras 2, 3, 4/8 y 9.

-- 2. Precio al minuto: último escaneo del juego por casa y objeto, solo si es posterior a la última foto de la API.
create table if not exists public.precio_juego (
  casa smallint, item int, precio_min bigint, cantidad int, ofertas int, t timestamptz, usuario text,
  primary key (casa, item)
);
alter table public.precio_juego enable row level security;
drop policy if exists lectura on public.precio_juego;
create policy lectura on public.precio_juego for select to authenticated using (true);
revoke all on public.precio_juego from anon;
grant select on public.precio_juego to authenticated;

create or replace function fyt.refrescar_precio_juego() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.precio_juego where true; -- "where true": las peticiones de la API exigen WHERE en los DELETE
  insert into public.precio_juego
  select distinct on (o.casa, o.item) o.casa, o.item, o.precio_min, o.cantidad, o.ofertas, o.t, o.usuario
  from public.obs_resumen o
  join (select casa, max(t) t from fyt.fuente group by casa) f on f.casa = o.casa
  where o.casa in (113, 116) and o.t > f.t and o.t > now() - interval '3 hours' and o.precio_min > 0
  order by o.casa, o.item, o.t desc;
end $$;
revoke all on function fyt.refrescar_precio_juego() from public, anon, authenticated;

-- 3. Mis resultados: compras y ventas reales apuntadas por el usuario
create table if not exists public.movimiento (
  id bigint generated always as identity primary key,
  usuario uuid not null default auth.uid() references auth.users (id) on delete cascade,
  t timestamptz not null default now(),
  item int not null,
  casa smallint check (casa in (113, 116)),           -- null = vendedor (NPC)
  lado text not null check (lado in ('comprar', 'vender')),
  cantidad int not null check (cantidad > 0),
  precio bigint not null check (precio >= 0),          -- cobre por unidad, antes de comisión
  orden bigint references public.orden (id) on delete set null,
  nota text check (char_length(nota) <= 200)
);
create index if not exists movimiento_usuario on public.movimiento (usuario, t);
alter table public.movimiento enable row level security;
drop policy if exists propios on public.movimiento;
create policy propios on public.movimiento for all to authenticated using (usuario = auth.uid()) with check (usuario = auth.uid());
revoke all on public.movimiento from anon;
grant select, insert, update, delete on public.movimiento to authenticated;

-- 4 y 8. Objetos vigilados: favorito (sin precio) o alerta (con precio objetivo)
create table if not exists public.vigilado (
  usuario uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item int not null,
  casa smallint check (casa in (113, 116)),            -- null = cualquiera de las dos
  precio bigint check (precio is null or precio > 0),  -- null = solo favorito
  sentido text not null default 'baja' check (sentido in ('baja', 'sube')),
  nota text check (char_length(nota) <= 200),
  creado timestamptz not null default now(),
  primary key (usuario, item)
);
alter table public.vigilado enable row level security;
drop policy if exists propios on public.vigilado;
create policy propios on public.vigilado for all to authenticated using (usuario = auth.uid()) with check (usuario = auth.uid());
revoke all on public.vigilado from anon;
grant select, insert, update, delete on public.vigilado to authenticated;

-- 9. Invitar colegas (solo administradores)
create or replace function public.web_invitar(p_email text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_email text := lower(trim(p_email)); v_id uuid;
begin
  if not exists (select 1 from fyt.admin a where a.usuario = auth.uid()) then
    raise exception 'solo administradores' using errcode = '42501';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'email no válido'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then return 'ya tenía acceso'; end if;
  if (select count(*) from auth.users) >= 30 then raise exception 'límite de 30 cuentas'; end if;
  v_id := gen_random_uuid();
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current,
    phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email, '', now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', '', '', '', '');
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now(), now());
  return 'invitado';
end $$;

create or replace function public.web_cuentas()
returns table (email text, creada timestamptz, ultima_entrada timestamptz, admin boolean, clave_addon_usada timestamptz, ordenes bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from fyt.admin a where a.usuario = auth.uid()) then
    raise exception 'solo administradores' using errcode = '42501';
  end if;
  return query
  select u.email::text, u.created_at, u.last_sign_in_at, exists (select 1 from fyt.admin a where a.usuario = u.id),
         (select c.usada from fyt.clave_addon c where c.usuario = u.id),
         (select count(*) from public.orden o where o.usuario = u.id)
  from auth.users u order by u.created_at;
end $$;

create or replace function public.web_quitar_cuenta(p_email text) returns text
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not exists (select 1 from fyt.admin a where a.usuario = auth.uid()) then
    raise exception 'solo administradores' using errcode = '42501';
  end if;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then return 'no existe'; end if;
  if exists (select 1 from fyt.admin a where a.usuario = v_id) then raise exception 'no se puede quitar a un administrador'; end if;
  delete from auth.users where id = v_id;
  return 'quitada';
end $$;
revoke all on function public.web_invitar(text), public.web_cuentas(), public.web_quitar_cuenta(text) from public, anon;
grant execute on function public.web_invitar(text), public.web_cuentas(), public.web_quitar_cuenta(text) to authenticated;

-- 7. Minigráficos: precio mínimo de las últimas 24 h para una lista de objetos (los visibles en pantalla, máx. 200)
create or replace function public.web_chispas(p_casa smallint, p_items int[])
returns table (item int, t timestamptz[], precio int[])
language sql stable security definer set search_path = public as $$
  select h.item, array_agg(h.t order by h.t), array_agg(coalesce(h.precio_min, 0) order by h.t)
  from public.hora h
  where h.casa = p_casa and h.tipo in ('c', 'i') and h.item = any (p_items[1:200]) and h.t > now() - interval '24 hours'
  group by h.item;
$$;
revoke all on function public.web_chispas(smallint, int[]) from public, anon;
grant execute on function public.web_chispas(smallint, int[]) to authenticated;
