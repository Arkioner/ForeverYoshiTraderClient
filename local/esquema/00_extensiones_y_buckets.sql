-- Lo que SIEMPRE hace falta en la base local, tengas o no copia de la nube.
-- Lo ejecuta iniciar.ps1 (como supabase_admin, con docker exec). Se puede repetir sin problema.
--
-- Variable de entorno que lee (la pone iniciar.ps1, no se escribe aquí): SERVICE_ROLE_KEY
--
-- NO crea el esquema "fyt" ni las tablas: eso viene de la copia de la nube (restaurar_de_la_nube.ps1)
-- o de huecos_inferidos.sql + los .sql de ../../supabase (ver INVENTARIO.md).

-- Extensiones que usa el SQL del proyecto (en la nube estaban activadas desde el panel).
--   http         -> extensions.http(...): fyt.procesar, fyt.rellenar_objetos, fyt.publicar_lua...
--   pg_cron      -> tareas programadas (cron.schedule)
--   pg_net       -> net.http_post desde pg_cron hacia las Edge Functions (ya la crea 98-webhooks.sql)
--   supabase_vault -> vault.decrypted_secrets (clave service_role, credenciales de Blizzard...)
create extension if not exists http with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists supabase_vault cascade;

-- Buckets de Storage. "estado" privado (fotos y estado de la recogida), "datos" público (113.lua y 116.lua,
-- que baja el programa del PC sin clave). Si ya existen no se tocan.
insert into storage.buckets (id, name, public)
values ('estado', 'estado', false), ('datos', 'datos', true)
on conflict (id) do nothing;

-- Secreto "service_role" de Vault: lo lee fyt.publicar_lua para subir 113.lua / 116.lua a Storage.
-- Aquí va la clave service_role LOCAL (la de .env), nunca la de la nube.
\set k `echo "$SERVICE_ROLE_KEY"`
select vault.update_secret(id, :'k') from vault.secrets where name = 'service_role' and :'k' <> '';
select vault.create_secret(:'k', 'service_role', 'Clave service_role local (la usa fyt.publicar_lua)')
where :'k' <> '' and not exists (select 1 from vault.secrets where name = 'service_role');
