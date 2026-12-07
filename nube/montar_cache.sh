#!/bin/bash
# Monta (o rehace) el proyecto de Supabase en la nube como CACHÉ de Blizzard: despliega recoger y archivo,
# pone los secretos y aplica cache.sql (buckets, Vault, cron). Idempotente: se puede repetir.
#
# Uso:  REF=<ref del proyecto> bash nube/montar_cache.sh
# Variables (opcionales salvo REF; nunca se imprimen):
#   SUPABASE_ACCESS_TOKEN   token personal de la API de gestión (supabase.com/dashboard/account/tokens).
#                           Si no está, se llama sin cabecera (en sesiones de Claude la pone el proxy).
#   CLAVE_CRON              x-clave con la que cron llama a recoger. Si falta, se genera una nueva.
#   CLAVE_SUBIDA            x-clave de archivo (la que pone el PC en CACHE_CLAVE). Si falta, NO se toca la que haya.
#   BLIZZARD_CLIENT_ID / BLIZZARD_CLIENT_SECRET   si faltan, NO se tocan (se pueden pegar en el panel:
#                           Edge Functions > Secrets).
#   FYT_CRUDO_DIAS          días de fotos crudas que se guardan (por defecto 15: ~26 MB/día = ~400 MB de 1 GB gratis de Storage).
set -euo pipefail
: "${REF:?falta REF}"
DIR=$(cd "$(dirname "$0")/.." && pwd)
API="https://api.supabase.com/v1/projects/$REF"
AUTH=(); [ -n "${SUPABASE_ACCESS_TOKEN:-}" ] && AUTH=(-H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN")

echo "== 1/3 Edge Functions (desde local/volumes/functions)"
for f in recoger archivo; do
  code=$(curl -s -o /tmp/deploy_$f.json -w "%{http_code}" "${AUTH[@]}" -X POST "$API/functions/deploy?slug=$f" \
    -F "metadata={\"name\":\"$f\",\"entrypoint_path\":\"index.ts\",\"verify_jwt\":false};type=application/json" \
    -F "file=@$DIR/local/volumes/functions/$f/index.ts;filename=index.ts")
  echo "   $f: HTTP $code"; [ "$code" = 201 ] || [ "$code" = 200 ] || { cat /tmp/deploy_$f.json; exit 1; }
done

echo "== 2/3 Secretos"
CLAVE_CRON=${CLAVE_CRON:-$(python3 -c "import secrets;print(secrets.token_urlsafe(32))")}
export CLAVE_CRON REF FYT_CRUDO_DIAS=${FYT_CRUDO_DIAS:-15}
python3 - "$API" <<'PY' > /tmp/secretos.json
import json, os, sys
s = [{"name": "CLAVE_CRON", "value": os.environ["CLAVE_CRON"]},
     {"name": "FYT_CRUDO_DIAS", "value": os.environ.get("FYT_CRUDO_DIAS") or "15"}]
for k in ("CLAVE_SUBIDA", "BLIZZARD_CLIENT_ID", "BLIZZARD_CLIENT_SECRET"):
    if os.environ.get(k): s.append({"name": k, "value": os.environ[k]})
print(json.dumps(s))
PY
code=$(curl -s -o /dev/null -w "%{http_code}" "${AUTH[@]}" -X POST "$API/secrets" -H "Content-Type: application/json" --data-binary @/tmp/secretos.json)
rm -f /tmp/secretos.json
echo "   HTTP $code; nombres: $(curl -s "${AUTH[@]}" "$API/secrets" | python3 -c "import json,sys;print(', '.join(x['name'] for x in json.load(sys.stdin) if not x['name'].startswith('SUPABASE_')))")"

echo "== 3/3 cache.sql (buckets, Vault, cron)"
python3 - "$DIR/nube/cache.sql" <<'PY' > /tmp/cache_q.json
import json, os, sys
sql = open(sys.argv[1], encoding="utf8").read()
lit = lambda v: "'" + v.replace("'", "''") + "'"
sql = sql.replace(":'CLAVE_CRON'", lit(os.environ["CLAVE_CRON"])).replace(":'REF'", lit(os.environ["REF"]))
print(json.dumps({"query": sql}))
PY
code=$(curl -s -o /tmp/cache_r.json -w "%{http_code}" "${AUTH[@]}" -X POST "$API/database/query" -H "Content-Type: application/json" --data-binary @/tmp/cache_q.json)
rm -f /tmp/cache_q.json
echo "   HTTP $code"; [ "$code" = 201 ] || [ "$code" = 200 ] || { cat /tmp/cache_r.json; exit 1; }
echo "Listo. Tareas: $(curl -s "${AUTH[@]}" -X POST "$API/database/query" -H 'Content-Type: application/json' -d '{"query":"select string_agg(jobname||chr(32)||schedule, chr(44)||chr(32) order by jobname) j from cron.job"}' | python3 -c "import json,sys;print(json.load(sys.stdin)[0]['j'])")"
