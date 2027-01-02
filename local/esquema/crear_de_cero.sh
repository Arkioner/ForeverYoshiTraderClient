#!/bin/bash
# Crea TODO el esquema de ForeverYoshiTrader sobre la base local recién arrancada, sin copia de la nube.
# Se ejecuta DENTRO del contenedor fyt-db (psql por el socket, sin contraseñas; ./esquema y ../supabase van montados en
# /esquema y /supabase). Lo lanza ../crear_de_cero.ps1 (Windows) o:
#     docker exec -e SERVICE_ROLE_KEY -e ADMIN_EMAIL -e BLIZZARD_CLIENT_ID -e BLIZZARD_CLIENT_SECRET -e CLAVE_CRON -e MODO_RECOGIDA fyt-db bash /esquema/crear_de_cero.sh
#
# Variables de entorno (llegan solo a este proceso; ninguna se imprime):
#   SERVICE_ROLE_KEY         obligatoria: la clave service_role local (la de .env); va a Vault ('service_role')
#   ADMIN_EMAIL              email del administrador de la web (enlace mágico). Si falta, no se crea usuario
#   BLIZZARD_CLIENT_ID/SECRET  credenciales de Blizzard -> Vault ('blizzard_client_id', 'blizzard_client_secret'). Opcionales
#   CLAVE_CRON               opcional -> Vault ('clave_cron')
#   MODO_RECOGIDA            cache (por defecto: tarea fyt-ingerir, alimenta la base de la caché/archivo) o directo (fyt-procesar-*, baja de Blizzard)
#   FORZAR=1                 aplicar aunque public.hora ya tenga filas sin haberlo creado este script (p. ej. tras restaurar la nube)
#
# Idempotente: todo es "create ... if not exists" / "create or replace" / upsert, el cron se reemplaza por nombre y
# los secretos se actualizan. Repetirlo no borra datos. Para empezar de cero de verdad: ..\parar.ps1 -BorrarDatos.
set -uo pipefail
export PGOPTIONS='-c client_min_messages=warning'

: "${SERVICE_ROLE_KEY:?falta SERVICE_ROLE_KEY (la clave service_role de .env)}"
# psql \getenv no define la variable si no existe en el entorno: que existan siempre, aunque vacías
export MODO_RECOGIDA="${MODO_RECOGIDA:-cache}"   # cache | directo: qué tareas de recogida crea cron_inferido.sql
case "$MODO_RECOGIDA" in cache|directo) ;; *) echo "ERROR: MODO_RECOGIDA debe ser cache o directo (vale '$MODO_RECOGIDA')" >&2; exit 1;; esac
export ADMIN_EMAIL="${ADMIN_EMAIL:-}" BLIZZARD_CLIENT_ID="${BLIZZARD_CLIENT_ID:-}" BLIZZARD_CLIENT_SECRET="${BLIZZARD_CLIENT_SECRET:-}" CLAVE_CRON="${CLAVE_CRON:-}"
P() { psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }
A() { psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres "$@"; }
fallo() { echo "ERROR: $*" >&2; exit 1; }

# Orden de ejecución (INVENTARIO.md, sección 1; comprobado contra una base real recién creada).
# Un archivo por línea: "<usuario> <ruta dentro del contenedor>".
ORDEN=(
  "A /esquema/00_extensiones_y_buckets.sql"       # extensiones http, pg_cron, pg_net, vault; buckets estado y datos
  "A /esquema/secretos_vault.sql"                 # service_role, blizzard_*, clave_cron (desde variables de entorno)
  "P /esquema/huecos_inferidos.sql"               # INFERIDO: esquema fyt, fyt.cache, public.hora, public.dia, fyt.token()
  "P /esquema/nube/capa2.sql"                     # fyt.activa/fuente/registro, fyt.procesar_foto, fyt.procesar (envoltorio)
  "P /esquema/ingesta.sql"                        # fyt.ingesta (estado de la función Edge "ingerir")
  "P /esquema/nube/obs_juego.sql"                 # obs_*, subidas, columnas visto/fin_antes de activa
  "P /supabase/web_fase1.sql"                     # public.objeto, public.resumen, web_estado, web_historial (1ª versión)
  "P /supabase/web_fase2.sql"                     # orden, fyt.clave_addon, ordenes_addon
  "P /supabase/web_cerrar_anon.sql"
  "P /supabase/web_buzon.sql"                     # buzon, buzon_oculto
  "P /supabase/web_buzon_tipos.sql"
  "P /supabase/web_buzon_cantidad.sql"
  "P /supabase/web_existencias.sql"               # usa buzon_oculto y buzon_filtrar_oculto
  "P /esquema/reaplicar_antes.sql"                # solo al repetir (ver el archivo)
  "P /supabase/web_actividad.sql"                 # fyt.admin
  "P /supabase/web_subidas_cuenta.sql"
  "P /supabase/web_mejoras.sql"
  "P /supabase/web_fuentes.sql"
  "P /supabase/web_nombre_en.sql"
  "P /supabase/web_nota_item.sql"
  "P /supabase/web_vendedor.sql"
  "P /supabase/web_tandas.sql"
  "P /supabase/web_recetas_sabidas.sql"
  "P /supabase/web_lector.sql"                    # después de todas las tablas de usuario
  "P /supabase/web_habilidad.sql"                 # necesita es_lector()
  "P /supabase/web_nombre_apellido.sql"           # claves "Nombre Apellido-Reino" en buzon, inventario, receta_sabida y habilidad
  "P /supabase/semana_y_perfil.sql"
  "P /supabase/perfil_precio.sql"
  "P /supabase/web_historial_dia.sql"             # create index concurrently: psql sin transacción
  "P /supabase/objetos_del_juego.sql"
  "P /supabase/ordenes_addon_lua.sql"
  "P /supabase/fyt_aplicar_libros.sql"
  "P /esquema/nube/capa4_lua.sql"                 # fyt.lua (1ª), fyt.publicar_lua (URL local)
  "P /supabase/fyt_lua_cuantiles.sql"             # fyt.lua vigente
  "P /esquema/nube/limpieza.sql"                  # fyt.limpiar (antigua) + cron fyt-limpiar; DEBE ir antes que fyt_limpiar.sql
  "P /supabase/fyt_limpiar.sql"                   # fyt.limpiar vigente (guarda 1 día de escaneos)
  "P /supabase/cron_mantenimiento.sql"            # cron fyt-objetos, fyt-reindex
  "P /esquema/cron_inferido.sql"                  # INFERIDO: cron de recogida (según MODO_RECOGIDA), resumen, lua, compactar, libros
  "A /esquema/crear_admin.sql"                    # usuario administrador (ADMIN_EMAIL)
)

# ---------------------------------------------------------------- comprobaciones
A -Atc "select 1" > /dev/null 2>&1 || fallo "no se puede conectar a Postgres (¿está sana la base? docker compose ps)"
[ "$(A -Atc "select count(*) from pg_class where oid = to_regclass('storage.buckets') or oid = to_regclass('auth.users')")" = "2" ] \
  || fallo "Auth o Storage aún no han creado sus tablas. Espera un minuto y repite."
hora_filas=$(A -Atc "select count(*) from public.hora" 2>/dev/null); hora_filas=${hora_filas:-0}
marca=$(A -Atc "select count(*) from fyt.cache where clave = 'crear_de_cero'" 2>/dev/null); marca=${marca:-0}
if [ "$hora_filas" != "0" ] && [ "$marca" = "0" ] && [ "${FORZAR:-}" != "1" ]; then
  fallo "public.hora ya tiene datos y no los creó este script (¿restauraste la nube?). Esto sobrescribiría fyt.token() y otras funciones. Con FORZAR=1 se aplica igualmente."
fi
for f in "${ORDEN[@]}"; do [ -f "${f#* }" ] || fallo "falta ${f#* } (¿el compose monta ./esquema en /esquema y ../supabase en /supabase?)"; done

# ---------------------------------------------------------------- aplicar
n=0; total=${#ORDEN[@]}
for entrada in "${ORDEN[@]}"; do
  n=$((n + 1)); u=${entrada%% *}; f=${entrada#* }
  printf '[%2d/%d] %s\n' "$n" "$total" "${f#/}"
  # (la salida de las consultas sueltas de los .sql se descarta; los errores salen por stderr)
  salida=/dev/null; case "$f" in */secretos_vault.sql|*/crear_admin.sql) salida=/dev/stdout;; esac   # estos dos cuentan qué hicieron
  if [ "$u" = A ]; then A -o "$salida" -f "$f" || fallo "falló ${f#/}"; else P -o "$salida" -f "$f" || fallo "falló ${f#/}"; fi
done

A -qc "insert into fyt.cache values ('crear_de_cero', now()::text, null) on conflict (clave) do update set valor = excluded.valor" \
  || fallo "no se pudo anotar la marca en fyt.cache"
A -qc "notify pgrst, 'reload schema'" > /dev/null

# ---------------------------------------------------------------- resumen
echo
echo "== Tareas de cron:"
P -Atc "select '   ' || rpad(jobname, 20) || rpad(schedule, 16) || case when active then '' else '(INACTIVA)' end from cron.job order by jobname"
echo "== Modo de recogida: $MODO_RECOGIDA"
if [ "$MODO_RECOGIDA" = cache ] && [ -z "$CLAVE_CRON" ]; then
  echo "   AVISO: falta CLAVE_CRON en .env: la tarea fyt-ingerir no podrá llamar a la función ingerir."
fi
echo "== fyt.token(): t = hay token de Blizzard; sin credenciales falla con un mensaje claro (nunca se muestra el token):"
P -Atc "select length(fyt.token()) > 0" 2>&1 | sed 's/^/   /' | head -3
if [ "$MODO_RECOGIDA" = cache ]; then
  echo "== Listo. Base creada sin datos: se llenará con la caché de la nube (CACHE_URL/CACHE_CLAVE) y/o el archivo del PC (ARCHIVO_CARPETA); LEEME.md."
else
  echo "== Listo. Base creada sin datos: la recogida empieza en cuanto haya credenciales de Blizzard en Vault (LEEME.md)."
fi
