#!/bin/bash
# Equivalente en bash de ../generar_env.ps1: crea local/.env a partir de .env.ejemplo con claves aleatorias.
# Uso (desde local/):  bash herramientas/generar_env.sh [--forzar]
# Necesita bash, openssl y tr (Linux, macOS, Git Bash de Windows). No muestra ningún secreto salvo la ANON_KEY (pública).
set -euo pipefail

carpeta="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ejemplo="$carpeta/.env.ejemplo"
destino="$carpeta/.env"
[ -f "$ejemplo" ] || { echo "No encuentro $ejemplo" >&2; exit 1; }
if [ -f "$destino" ] && [ "${1:-}" != "--forzar" ]; then
  echo "Ya existe $destino. No lo toco (usa --forzar solo antes de crear la base de datos)."
  exit 0
fi

aleatorio() { # $1 = largo; letras y números sin ambigüedades (sin 0/O, 1/l/I)
  local s=""
  while [ "${#s}" -lt "$1" ]; do
    s="$s$(head -c 256 /dev/urandom | LC_ALL=C tr -dc 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789')"
  done
  printf '%s' "${s:0:$1}"
}
hex() { openssl rand -hex "$1"; }
b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
jwt() { # $1 = rol, $2 = secreto
  local ahora caduca cab carga firmando firma
  ahora=$(date +%s); caduca=$((ahora + 10 * 365 * 24 * 3600))
  cab=$(printf '%s' '{"alg":"HS256","typ":"JWT"}' | b64url)
  carga=$(printf '{"role":"%s","iss":"supabase","iat":%s,"exp":%s}' "$1" "$ahora" "$caduca" | b64url)
  firmando="$cab.$carga"
  firma=$(printf '%s' "$firmando" | openssl dgst -sha256 -hmac "$2" -binary | b64url)
  printf '%s.%s' "$firmando" "$firma"
}

JWT_SECRET_V=$(aleatorio 48)
declare -A V=(
  [POSTGRES_PASSWORD]=$(aleatorio 32)
  [JWT_SECRET]=$JWT_SECRET_V
  [ANON_KEY]=$(jwt anon "$JWT_SECRET_V")
  [SERVICE_ROLE_KEY]=$(jwt service_role "$JWT_SECRET_V")
  [DASHBOARD_PASSWORD]=$(aleatorio 20)
  [PG_META_CRYPTO_KEY]=$(aleatorio 40)
  [S3_PROTOCOL_ACCESS_KEY_ID]=$(hex 16)
  [S3_PROTOCOL_ACCESS_KEY_SECRET]=$(hex 32)
  [CLAVE_SUBIDA]=$(aleatorio 32)
  [CLAVE_CRON]=$(aleatorio 32)
)

: > "$destino.tmp"
while IFS= read -r linea || [ -n "$linea" ]; do
  if [[ "$linea" =~ ^([A-Z0-9_]+)=GENERADO[[:space:]]*$ ]]; then
    k="${BASH_REMATCH[1]}"
    [ -n "${V[$k]+x}" ] || { echo "$k está marcado GENERADO pero el script no sabe generarlo." >&2; rm -f "$destino.tmp"; exit 1; }
    printf '%s=%s\n' "$k" "${V[$k]}" >> "$destino.tmp"
  else
    printf '%s\n' "$linea" >> "$destino.tmp"
  fi
done < "$ejemplo"
chmod 600 "$destino.tmp" 2>/dev/null || true
mv "$destino.tmp" "$destino"

echo "Creado $destino (guarda una copia fuera del repositorio: sin él no se abre la base ya creada)."
echo "ANON_KEY (pública, para la web): ${V[ANON_KEY]}"
