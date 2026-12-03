#!/bin/bash
# Prueba de humo de la pila local: llama a las RPC y tablas que usa la web (src/), a las Edge Functions subir y archivo,
# y comprueba que todo existe y responde (vacío vale). Hace una sesión con enlace mágico (sesion_prueba.sh).
# Uso (desde local/, con la pila arrancada y crear_de_cero hecho):  bash herramientas/prueba_de_humo.sh correo@del.admin
# Sale con código 0 si todo OK; si no, el número de pruebas que fallan. Deja unos datos de prueba mínimos en la base
# (una subida con usuario "humo", un personaje "PjHumo" que se vuelve a ocultar, la clave del addon de ese usuario se regenera).
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
email="${1:?uso: prueba_de_humo.sh <email del administrador>}"
val() { grep "^$1=" .env | head -1 | cut -d= -f2-; }
anon=$(val ANON_KEY); subida=$(val CLAVE_SUBIDA); cron=$(val CLAVE_CRON); pgw=$(val API_GW_HTTP_PORT); pgw=${pgw:-8000}
api="http://localhost:$pgw"
tok=$(bash herramientas/sesion_prueba.sh "$email") || { echo "No se pudo obtener sesión"; exit 99; }

fallos=0; cuerpo=""; codigo=""
llamar() { # método ruta [json] [cabeceras extra...]   -> $codigo y $cuerpo
  local m=$1 ruta=$2 d=${3:-} ; shift 3 2>/dev/null || shift $#
  local args=(-s -m 120 -o /tmp/humo.out -w '%{http_code}' -X "$m" "$api$ruta" -H "apikey: $anon" -H "Authorization: Bearer ${TOK:-$tok}" -H 'Content-Type: application/json')
  [ -n "$d" ] && args+=(-d "$d")
  for h in "$@"; do args+=(-H "$h"); done
  codigo=$(curl "${args[@]}"); cuerpo=$(cat /tmp/humo.out)
}
fila() { # nombre esperado(s) detalle
  local estado=FALLA
  case " $2 " in *" $codigo "*) estado=ok;; esac
  [ "$estado" = FALLA ] && fallos=$((fallos + 1))
  printf '%-34s %-6s %-4s %s\n' "$1" "$estado" "$codigo" "$(printf '%s' "$cuerpo" | tr '\n' ' ' | cut -c1-${3:-70})"
}
rpc() { llamar POST "/rest/v1/rpc/$1" "${2:-{\}}"; fila "rpc/$1" "200 204"; }
tabla() { llamar GET "/rest/v1/$1?select=*&limit=1"; fila "tabla $1" "200"; }

printf '%-34s %-6s %-4s %s\n' PRUEBA RESULT HTTP RESPUESTA
echo "--- RPC de la web (sesión de administrador)"
rpc web_soy_admin; rpc web_estado; rpc web_fuentes
rpc web_historial '{"p_item":2589,"p_dias":30}'; rpc web_perfil '{"p_item":2589}'
rpc web_chispas '{"p_casa":113,"p_items":[2589]}'; rpc web_libro '{"p_items":[2589]}'
rpc web_refrescar_precios; rpc web_actividad; rpc web_cuentas
rpc estado_clave_addon
llamar POST /rest/v1/rpc/nueva_clave_addon '{}'; fila "rpc/nueva_clave_addon" "200"; clave_addon=$(printf '%s' "$cuerpo" | tr -d '"')
llamar POST /rest/v1/rpc/web_invitar '{"p_email":"humo2@example.invalid"}'; fila "rpc/web_invitar" "200"
llamar POST /rest/v1/rpc/web_quitar_cuenta '{"p_email":"humo2@example.invalid"}'; fila "rpc/web_quitar_cuenta" "200"
llamar POST /rest/v1/rpc/web_ocultar_pj '{"p_pj":"PjHumo"}'; fila "rpc/web_ocultar_pj" "200"
llamar DELETE "/rest/v1/buzon_oculto?pj=eq.PjHumo" "" "Prefer: return=minimal"; fila "tabla buzon_oculto (borrar)" "200 204"

echo "--- Tablas que lee o escribe la web"
for t in buzon habilidad inventario orden receta_sabida tanda vigilado resumen objeto vendedor_item precio_juego; do tabla $t; done

echo "--- Seguridad: sin sesión (anon) las tablas de datos y las RPC de administrador deben estar cerradas"
TOK=$anon llamar GET "/rest/v1/resumen?select=*&limit=1"; fila "anon lee resumen (debe ser 401/403)" "401 403"
TOK=$anon llamar POST /rest/v1/rpc/web_actividad '{}'; fila "anon web_actividad (debe ser 401/403)" "401 403"
TOK=$anon llamar GET "/rest/v1/hora?select=*&limit=1"; fila "anon lee hora (404/401/403)" "401 403 404"

echo "--- Edge Functions y Storage"
ahora=$(date +%s)
lua="ForeverYoshiTraderSubida = { reino = \"Humo\", envios = {
 { c = 113, t = $ahora, f = \"total\", r = { [2589] = { 100, 20, 3 } } },
 { c = 113, t = $ahora, f = \"libro\", k = \"i\", i = 2589, completo = true, l = { { 9001, 2, 100, 3600, 1 } } } },
 mov = { { $ahora, \"vendida\", 2589, \"Paño de lino\", 1, 100, 100, 5, 5, 113, \"PjHumo\" } },
 inv = { PjHumo = { bolsas = { t = $ahora, i = { [2589] = 4 } } } } }"
llamar POST /functions/v1/subir "$lua" "x-clave: $subida" "x-usuario: humo"; fila "edge subir (x-clave común)" "200" 110
llamar POST /functions/v1/subir "$lua" "x-clave: $subida" "x-usuario: humo" "x-clave-addon: $clave_addon"; fila "edge subir (+clave personal, buzón)" "200" 160
llamar POST /functions/v1/subir "$lua" "x-clave: mala"; fila "edge subir clave mala (debe ser 401)" "401"
llamar GET "/functions/v1/archivo?lista=1" "" "x-clave: $subida"; fila "edge archivo ?lista=1" "200"
llamar GET "/functions/v1/archivo?lista=1" "" "x-clave: mala"; fila "edge archivo clave mala (401)" "401"
llamar GET "/functions/v1/ingerir?seco=1" "" "x-clave: $cron"; fila "edge ingerir ?seco=1 (x-clave cron)" "200" 120
llamar GET "/functions/v1/ingerir?seco=1" "" "x-clave: mala"; fila "edge ingerir clave mala (401)" "401"
# fyt.publicar_lua es solo para el servidor: se lanza dentro del contenedor (el cron lo hace solo cada 10 minutos)
docker exec fyt-db psql -X -q -At -U postgres -d postgres -c "select fyt.publicar_lua(113::smallint, true)" > /dev/null 2>&1
curl -s -o /tmp/humo.lua -w '%{http_code}' "$api/storage/v1/object/public/datos/113.lua" > /tmp/humo.cod
codigo=$(cat /tmp/humo.cod); cuerpo=$(head -c 80 /tmp/humo.lua); fila "storage público datos/113.lua" "200"
llamar POST /rest/v1/rpc/fyt_aplicar_libros '{}'; fila "rpc/fyt_aplicar_libros con sesión (debe ser 401/403)" "401 403"

echo "--- Efecto de la subida"
llamar GET "/rest/v1/buzon?select=pj,tipo,nombre&limit=3"; fila "buzón con la venta subida" "200"
llamar GET "/rest/v1/inventario?select=pj,item,n&limit=3"; fila "inventario con lo subido" "200"
llamar POST /rest/v1/rpc/web_actividad '{}'; fila "web_actividad con la subida" "200" 120

echo
[ "$fallos" = 0 ] && echo "TODO OK" || echo "$fallos prueba(s) fallan"
exit "$fallos"
