#!/bin/bash
# Pide un enlace mágico a la API local, lo lee en Mailpit, lo canjea y escribe el access_token (JWT de sesión) por pantalla.
# Sirve para probar la API a mano (curl con "Authorization: Bearer <token>") y lo usan las pruebas de humo.
# Uso (desde local/, con la pila arrancada):  bash herramientas/sesion_prueba.sh correo@del.admin
# Necesita bash, curl y sed (también en Git Bash). Lee ANON_KEY y los puertos de .env.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
email="${1:?uso: sesion_prueba.sh <email de un usuario existente>}"
val() { grep "^$1=" .env | head -1 | cut -d= -f2-; }
anon=$(val ANON_KEY); pgw=$(val API_GW_HTTP_PORT); pgw=${pgw:-8000}; pml=$(val MAILPIT_HTTP_PORT); pml=${pml:-8025}
api="http://localhost:$pgw"; mail="http://localhost:$pml"

curl -s -X DELETE "$mail/api/v1/messages" > /dev/null || true     # bandeja vacía: así el único correo es el nuevo
sleep 1   # GoTrue limita a un correo cada 5 s (GOTRUE_SMTP_MAX_FREQUENCY)
r=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$api/auth/v1/otp" -H "apikey: $anon" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$email\",\"create_user\":false}")
[ "$r" = "200" ] || { echo "ERROR: /auth/v1/otp respondió $r (¿existe el usuario? ¿está arrancada la pila?)" >&2; exit 1; }

enlace=""
for _ in 1 2 3 4 5 6 7 8 9 10; do
  id=$(curl -s "$mail/api/v1/messages" | sed -n 's/.*"ID":"\([^"]*\)".*/\1/p' | head -1)
  if [ -n "$id" ]; then
    enlace=$(curl -s "$mail/api/v1/message/$id" | sed 's/\\u0026/\&/g; s/\\n/\n/g' | grep -o "$api/auth/v1/verify?[^ \"<)]*" | head -1 || true)
    [ -n "$enlace" ] && break
  fi
  sleep 1
done
[ -n "$enlace" ] || { echo "ERROR: no llegó el correo con el enlace a Mailpit ($mail)" >&2; exit 1; }

# GoTrue responde 303 con la sesión en el fragmento (#access_token=...&refresh_token=...)
loc=$(curl -s -o /dev/null -D - "$enlace" | tr -d '\r' | sed -n 's/^[Ll]ocation: //p' | head -1)
tok=$(printf '%s' "$loc" | sed -n 's/.*[#&]access_token=\([^&]*\).*/\1/p')
[ -n "$tok" ] || { echo "ERROR: el enlace no dio sesión (¿caducado o ya usado?). Respuesta: ${loc:0:120}" >&2; exit 1; }
printf '%s\n' "$tok"
