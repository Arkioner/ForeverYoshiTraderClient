#!/bin/bash
# Lo ejecuta restaurar_de_la_nube.ps1 DENTRO de un contenedor postgres:17 temporal (no hace falta instalar nada en Windows).
# Copia de la nube a la base local, tubería directa (nada se guarda en disco, ni siquiera temporalmente):
#
#   COPIA                                                                      DESTINO
#   auth.users, auth.identities (columnas comunes, sin las generadas)     ->   auth (GoTrue ya creó las tablas)
#   storage.buckets (definición de buckets)                               ->   storage
#   vault.decrypted_secrets (menos "service_role")                        ->   vault.create_secret (se recifran con la clave local)
#   esquemas public y fyt: estructura + datos (pg_dump)                   ->   public, fyt  (dueño: postgres)
#   cron.job                                                              ->   cron.schedule (con la URL de la nube cambiada a la local)
#
#   NO SE COPIA:
#   - storage.objects ni los ARCHIVOS de Storage (ver LEEME.md, "Archivos de Storage").
#   - Secretos de las Edge Functions (no se pueden leer de la nube): van en .env (CLAVE_SUBIDA, BLIZZARD_*...).
#   - Sesiones y tokens de auth (auth.sessions, refresh_tokens): hay que volver a entrar con el enlace mágico.
#   - Roles y contraseñas de la nube, configuración de proyecto, logs, pg_net, histórico de cron.job_run_details.
#
# Variables de entorno (las pone el .ps1; llegan solo al contenedor): NUBE_URI, LOCAL_PASS, SERVICE_KEY, URL_NUBE, URL_LOCAL
set -uo pipefail

: "${NUBE_URI:?falta NUBE_URI}" "${LOCAL_PASS:?falta LOCAL_PASS}" "${SERVICE_KEY:?falta SERVICE_KEY}"
: "${URL_NUBE:?falta URL_NUBE}" "${URL_LOCAL:?falta URL_LOCAL}"

LOCAL_HOST=db
N() { psql -X -q -v ON_ERROR_STOP=1 "$NUBE_URI" "$@"; }
L() { local u=$1; shift; PGPASSWORD="$LOCAL_PASS" psql -X -q -v ON_ERROR_STOP=1 -h "$LOCAL_HOST" -U "$u" -d postgres "$@"; }
paso() { echo; echo "== $*"; }
fallo() { echo "ERROR: $*" >&2; exit 1; }

# ---------------------------------------------------------------- 0. comprobaciones
paso "0/7 Comprobando conexiones"
vn=$(N -Atc "show server_version_num" 2>/dev/null) || fallo "no se puede conectar a la nube (¿cadena de conexión, contraseña con caracteres especiales sin codificar, IPv6?). Mira LEEME.md."
vl=$(L supabase_admin -Atc "show server_version_num" 2>/dev/null) || fallo "no se puede conectar a la base local (¿está arrancada? ejecuta iniciar.ps1)."
echo "Nube: Postgres ${vn:0:2}   Local: Postgres ${vl:0:2}"
[ "${vn:0:2}" -le "${vl:0:2}" ] || fallo "la nube tiene un Postgres más nuevo que el local; no se puede restaurar."

[ "$(L supabase_admin -Atc "select count(*) from pg_namespace where nspname = 'fyt'")" = "0" ] \
  || fallo "la base local ya tiene el esquema fyt. Esta restauración es solo para una base recién creada (ver LEEME.md: parar.ps1 -BorrarDatos)."
[ "$(L supabase_admin -Atc "select count(*) from auth.users")" = "0" ] \
  || fallo "la base local ya tiene usuarios. Esta restauración es solo para una base recién creada."
[ "$(L supabase_admin -Atc "select count(*) from pg_extension where extname in ('http','pg_cron','supabase_vault')")" = "3" ] \
  || fallo "faltan extensiones locales (http, pg_cron, supabase_vault). Ejecuta iniciar.ps1 primero."

# ---------------------------------------------------------------- utilidad: copiar una tabla por columnas comunes
cols() { # $1 = "N" o "L"; $2 esquema; $3 tabla -> nombres de columnas copiables, ordenados
  local q="select column_name from information_schema.columns where table_schema='$2' and table_name='$3' and is_generated = 'NEVER' order by column_name"
  if [ "$1" = N ]; then N -Atc "$q"; else L supabase_admin -Atc "$q"; fi | LC_ALL=C sort
}
copiar() {
  local s=$1 t=$2 cn cl comun solo_nube lista n
  cn=$(cols N "$s" "$t"); cl=$(cols L "$s" "$t")
  [ -n "$cn" ] || fallo "$s.$t no existe en la nube o no se puede leer"
  [ -n "$cl" ] || fallo "$s.$t no existe en la base local (¿GoTrue/Storage ya arrancaron y migraron?)"
  comun=$(LC_ALL=C comm -12 <(echo "$cn") <(echo "$cl"))
  solo_nube=$(LC_ALL=C comm -23 <(echo "$cn") <(echo "$cl") | paste -sd, -)
  [ -z "$solo_nube" ] || echo "   aviso: columnas de $s.$t que solo existen en la nube y NO se copian: $solo_nube"
  lista=$(echo "$comun" | sed 's/.*/"&"/' | paste -sd, -)
  N -c "COPY (select $lista from $s.$t) TO STDOUT" | L supabase_admin -c "COPY $s.$t ($lista) FROM STDIN" || fallo "falló la copia de $s.$t"
  n=$(L supabase_admin -Atc "select count(*) from $s.$t")
  echo "   $s.$t: $n filas"
}

# ---------------------------------------------------------------- 1. usuarios
paso "1/7 Usuarios de la web (auth.users, auth.identities)"
copiar auth users
copiar auth identities

# ---------------------------------------------------------------- 2. buckets
paso "2/7 Buckets de Storage"
N -Atc "select format('insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values (%L, %L, %L, %L, %L) on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;', id, name, public, file_size_limit, allowed_mime_types) from storage.buckets" \
  | L supabase_admin -f - || fallo "falló la copia de buckets"
L supabase_admin -Atc "select '   ' || id || ' (' || case when public then 'público' else 'privado' end || ')' from storage.buckets order by id"

# ---------------------------------------------------------------- 3. vault
paso "3/7 Secretos de Vault (menos service_role, que se rehace con la clave local)"
if N -Atc "select format('select vault.create_secret(%L, %L, %L);', decrypted_secret, name, coalesce(description, '')) from vault.decrypted_secrets where name is not null and name <> 'service_role'" > /dev/null 2>&1; then
  N -Atc "select format('select vault.create_secret(%L, %L, %L);', decrypted_secret, name, coalesce(description, '')) from vault.decrypted_secrets where name is not null and name <> 'service_role'" \
    | L supabase_admin -f - > /dev/null || fallo "falló la copia de los secretos"
  echo "   secretos copiados: $(L supabase_admin -Atc "select string_agg(name, ', ') from vault.secrets where name <> 'service_role'")"
else
  echo "   AVISO: este usuario de la nube no puede leer vault.decrypted_secrets. Los secretos (credenciales de Blizzard, clave del cron...) hay que crearlos a mano. Ver LEEME.md."
fi

# ---------------------------------------------------------------- 4. esquemas propios
paso "4/7 Esquemas public y fyt (estructura y datos). Puede tardar según el tamaño de public.hora"
errores=/tmp/errores_restauracion.txt
: > "$errores"
# --no-owner: todo queda a nombre de postgres (como en la nube). --no-publications/--no-subscriptions: no hay.
# Sin ON_ERROR_STOP: errores sueltos (p. ej. un GRANT a un rol que solo existe en la nube) no deben parar los datos.
# El esquema fyt se crea antes como supabase_admin (a nombre de postgres): postgres no siempre puede crear esquemas.
L supabase_admin -c "create schema if not exists fyt authorization postgres" || fallo "no se pudo crear el esquema fyt"
pg_dump "$NUBE_URI" -n public -n fyt --no-owner --no-publications --no-subscriptions \
  | sed 's/^CREATE SCHEMA fyt;$/CREATE SCHEMA IF NOT EXISTS fyt;/' \
  | PGPASSWORD="$LOCAL_PASS" psql -X -q -h "$LOCAL_HOST" -U postgres -d postgres -f - 2> "$errores" > /dev/null
rc=$?
nerr=$(grep -c "ERROR" "$errores" || true)
echo "   pg_dump | psql terminó (código $rc) con $nerr errores"
if [ "$nerr" != "0" ]; then
  echo "   Primeros errores (completos en el contenedor: $errores, que se borra al terminar):"
  grep -B1 -A2 "ERROR" "$errores" | head -40 | sed 's/^/   | /'
fi

# ---------------------------------------------------------------- 5. URLs de la nube dentro de funciones
paso "5/7 Cambiando $URL_NUBE por $URL_LOCAL dentro de las funciones (p. ej. fyt.publicar_lua)"
L postgres -v "url_nube=$URL_NUBE" -v "url_local=$URL_LOCAL" -f - <<'SQL'
select replace(pg_get_functiondef(p.oid), :'url_nube', :'url_local')
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'fyt') and p.prokind in ('f', 'p') and p.prosrc like '%' || :'url_nube' || '%' \gexec
SQL
echo "   funciones que aún mencionan la nube: $(L postgres -Atc "select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','fyt') and p.prosrc like '%supabase.co%'")"

# ---------------------------------------------------------------- 6. secreto service_role y cron
paso "6/7 Clave service_role local en Vault y tareas programadas (cron)"
L supabase_admin -f - <<SQL
select vault.update_secret(id, '$SERVICE_KEY') from vault.secrets where name = 'service_role';
select vault.create_secret('$SERVICE_KEY', 'service_role', 'Clave service_role local (la usa fyt.publicar_lua)')
where not exists (select 1 from vault.secrets where name = 'service_role');
SQL
N -Atc "select case when jobname is null then format('select cron.schedule(%L, %L);', schedule, command) else format('select cron.schedule(%L, %L, %L);', jobname, schedule, command) end from cron.job" \
  | sed "s#$URL_NUBE#$URL_LOCAL#g" \
  | L postgres -f - > /dev/null || echo "   AVISO: no se pudieron copiar los trabajos de cron (¿este usuario de la nube no puede leer cron.job?). Ver LEEME.md."
echo "   trabajos de cron locales:"
L postgres -Atc "select '   ' || coalesce(jobname, '(sin nombre)') || '  [' || schedule || ']' from cron.job order by jobid"

# ---------------------------------------------------------------- 7. cierre
paso "7/7 Cierre"
L supabase_admin -Atc "notify pgrst, 'reload schema'" > /dev/null
echo "   public.hora:  $(L postgres -Atc 'select count(*) from public.hora' 2>/dev/null || echo '?') filas"
echo "   public.dia:   $(L postgres -Atc 'select count(*) from public.dia' 2>/dev/null || echo '?') filas"
echo "   public.resumen: $(L postgres -Atc 'select count(*) from public.resumen' 2>/dev/null || echo '?') filas"
echo "   fyt.activa:   $(L postgres -Atc 'select count(*) from fyt.activa' 2>/dev/null || echo '?') filas"
echo "   usuarios:     $(L supabase_admin -Atc 'select count(*) from auth.users')"
echo
echo "Listo. Pendiente a mano (LEEME.md): archivos de Storage, BLIZZARD_* en .env, apuntar la web y el PC a local."
