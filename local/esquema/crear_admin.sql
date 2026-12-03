-- Crea el usuario administrador de la web (sin copia de la nube no hay ninguno). Lo aplica crear_de_cero.sh.
-- El email llega por la variable de entorno ADMIN_EMAIL (psql \getenv): no está escrito en el repositorio.
--
-- Es lo mismo que hace public.web_invitar (supabase/web_mejoras.sql: insert a mano en auth.users y auth.identities,
-- con los *_token en '' porque GoTrue no admite NULL) y además lo apunta en fyt.admin. Sin contraseña: se entra con el
-- enlace mágico (la web pide signInWithOtp con shouldCreateUser=false, así que la cuenta tiene que existir ya).
-- Se puede repetir: si el email ya existe solo se asegura de que esté en fyt.admin.
\getenv v_email ADMIN_EMAIL
select lower(trim(:'v_email')) as v_email \gset
select (:'v_email' ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') as email_valido \gset
\if :email_valido
  select set_config('fyt.admin_email', :'v_email', false) as _ \gset
  do $$
  declare v_email text := current_setting('fyt.admin_email'); v_id uuid;
  begin
    select id into v_id from auth.users where lower(email) = v_email;
    if v_id is null then
      v_id := gen_random_uuid();
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current,
        phone_change, phone_change_token, reauthentication_token)
      values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email, '', now(),
        '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', '', '', '', '');
      insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now(), now());
    end if;
    insert into fyt.admin (usuario) values (v_id) on conflict do nothing;
  end $$;
  select 'administrador: creado/asegurado (ver auth.users y fyt.admin)' as admin;
\else
  select 'administrador: NO creado (ADMIN_EMAIL vacío o no válido)' as admin;
\endif
