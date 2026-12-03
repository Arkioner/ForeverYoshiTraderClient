#!/bin/bash
# Llama a la función "ingerir" una y otra vez hasta que no quede nada pendiente (importar el archivo del PC o ponerse al día
# tras muchos días parado). Cada llamada procesa como mucho MAX fotos por fuente y unos SEG segundos (para no pasar el
# límite de las Edge Functions). Uso: bash herramientas/ingerir_todo.sh [fuente, p. ej. 113i] [max, por defecto 50]
cd "$(dirname "$0")/.." || exit 1
val() { grep -E "^$1=" .env | head -1 | cut -d= -f2- | tr -d '"\r'; }
clave=$(val CLAVE_CRON); puerto=$(val API_GW_HTTP_PORT); puerto=${puerto:-8000}
[ -n "$clave" ] || { echo "Falta CLAVE_CRON en .env" >&2; exit 1; }
filtro=""; [ -n "${1:-}" ] && filtro="fuente=$1&"
max=${2:-50}
while :; do
  r=$(curl -s -m 1500 -H "x-clave: $clave" "http://localhost:$puerto/functions/v1/ingerir?${filtro}max=$max&seg=240")
  echo "$r" | head -c 600; echo
  # sigue mientras la última llamada haya procesado algo (si procesó 0 no hay nada más que hacer o hay un error que ver arriba)
  echo "$r" | grep -q '"procesadas":[1-9]' || break
done
