# Caché de Blizzard en Supabase (nube)

Desde el 2026-12-03 el proyecto de Supabase **solo** guarda las fotos crudas de la casa de subastas, para que no haga
falta tener el PC encendido. Todo el procesado (histórico, web, Lua del addon) vive en el Docker del PC (`local/`),
que se alimenta de esta caché con la función local `ingerir` (ver `local/LEEME.md`, "De dónde salen los datos").

- Proyecto: `ForeverYoshiTradePlugin`, ref `vkgvqngpykezkryhvmrn`, región eu-west-2, plan gratis.
  (El anterior, `epudjyptckzvhganqtsx`, se borró el 2026-12-03 tras llenarse el disco y quedar en bucle de arranque.)
- Edge Functions: `recoger` (baja de Blizzard y guarda crudo en `estado`) y `archivo` (lista y sirve el crudo al PC).
  El código es el de `local/volumes/functions/`: uno solo para nube y local.
- Base: solo `pg_cron` + `pg_net`, el secreto `clave_cron` en Vault y las tareas `cache-*` (`nube/cache.sql`).
- Storage: bucket privado `estado` (crudo/<fuente>/<día>/<HHMM>.completa|delta.json.gz, `FYT_CRUDO_DIAS` días)
  y público `datos`.

## Rehacerlo desde cero
1. Crear el proyecto (panel o API) en la organización ForeverYoshiTrade.
2. `REF=<ref> bash nube/montar_cache.sh` (despliega, pone secretos y aplica `cache.sql`; idempotente).
3. Pegar en el panel, Edge Functions > Secrets: `BLIZZARD_CLIENT_ID`, `BLIZZARD_CLIENT_SECRET` y `CLAVE_SUBIDA`
   (o pasarlas como variables a `montar_cache.sh`).
4. En el PC, en `local/.env`: `CACHE_URL=https://<ref>.supabase.co/functions/v1/archivo` y `CACHE_CLAVE=<CLAVE_SUBIDA>`.

## Comprobar
- Tareas: `select jobname, schedule from cron.job;`
- Últimas llamadas: `select id, status_code, left(content, 200) from net._http_response order by id desc limit 8;`

## Tamaño
`FYT_CRUDO_DIAS=15` (bajado de 30 el 2026-12-07): el archivo real pesa unos 26 MB por día (4 fuentes), así que 15 días son unos 400 MB del GB gratis de
Storage. Si crece el mercado, mira el tamaño del bucket `estado` en el panel (Storage) y baja los días antes de llegar al límite.
