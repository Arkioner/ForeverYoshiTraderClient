-- Secretos de Vault que usa el SQL del proyecto. Lo aplica crear_de_cero.sh como supabase_admin.
-- Los valores llegan por variables de entorno del contenedor (psql \getenv): no están en este archivo ni salen por pantalla.
-- Si una variable llega vacía NO se toca el secreto que ya hubiera (así se puede repetir crear_de_cero sin borrar credenciales).
--
--   nombre en Vault           lo lee                                   viene de (.env)
--   service_role              fyt.publicar_lua (sube 113.lua/116.lua)   SERVICE_ROLE_KEY
--   blizzard_client_id        fyt.token()  [INFERIDO: nombres elegidos aquí]   BLIZZARD_CLIENT_ID
--   blizzard_client_secret    fyt.token()                                BLIZZARD_CLIENT_SECRET
--   clave_cron                (opcional) cron que llame a la función "recoger"   CLAVE_CRON
\getenv v_service SERVICE_ROLE_KEY
\getenv v_bid BLIZZARD_CLIENT_ID
\getenv v_bsec BLIZZARD_CLIENT_SECRET
\getenv v_cron CLAVE_CRON

create function pg_temp.poner_secreto(p_nombre text, p_valor text, p_desc text) returns text language plpgsql as $$
begin
  if p_valor is null or p_valor = '' then
    return p_nombre || ': ' || case when exists (select 1 from vault.secrets where name = p_nombre) then 'ya existía (sin cambios)' else 'SIN VALOR (falta en .env)' end;
  end if;
  if exists (select 1 from vault.secrets where name = p_nombre) then
    perform vault.update_secret(id, p_valor, p_nombre, p_desc) from vault.secrets where name = p_nombre;
    return p_nombre || ': actualizado';
  end if;
  perform vault.create_secret(p_valor, p_nombre, p_desc);
  return p_nombre || ': creado';
end $$;

select pg_temp.poner_secreto('service_role', :'v_service', 'Clave service_role local (la usa fyt.publicar_lua)') as vault
union all select pg_temp.poner_secreto('blizzard_client_id', :'v_bid', 'Blizzard API: client id (lo lee fyt.token)')
union all select pg_temp.poner_secreto('blizzard_client_secret', :'v_bsec', 'Blizzard API: client secret (lo lee fyt.token)')
union all select pg_temp.poner_secreto('clave_cron', :'v_cron', 'x-clave para llamar a la función recoger (opcional)');
