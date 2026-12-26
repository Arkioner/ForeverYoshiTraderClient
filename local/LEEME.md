# ForeverYoshiTrader en local (Supabase en Docker)

Esto levanta en tu PC con Windows lo mismo que tenías en la nube de Supabase: base de datos Postgres 17 con sus tareas
(pg_cron), inicio de sesión con enlace mágico, API REST, Storage (buckets `estado` y `datos`) y las Edge Functions
`recoger`, `subir`, `archivo` e `ingerir`. Además trae Studio, un panel para mirar las tablas.

Solo funciona desde este PC (todo escucha en `127.0.0.1`). Con el PC apagado, o con Docker parado, no se recoge nada.

**Camino principal: crear todo de cero** (la base de la nube se perdió y no hay copia). `iniciar.ps1` arranca la pila vacía y
`crear_de_cero.ps1` crea las tablas, funciones, tareas de cron, secretos y tu usuario administrador a partir de los `.sql` del repositorio.
Se empieza **sin histórico**: lo que había en la nube (`public.hora`, `public.dia`, perfiles, buzón, órdenes, usuarios) no se recupera;
vuelve a acumularse desde la primera foto de Blizzard. Restaurar de la nube (sección 7) es solo una alternativa si algún día vuelve a responder.

## 1. Requisitos

- Windows 10/11 con **Docker Desktop** (con el motor WSL 2, que es lo normal) abierto.
- **RAM**: aproximadamente 3 GB en uso con todo quieto; con la recogida y las consultas pesadas, de 4 a 5 GB. Con 8 GB en el PC
  puede ir justo (cierra el navegador o limita WSL en `.wslconfig`); con 16 GB va cómodo. Es una estimación, no una medida.
- **Disco**: unos 3 GB de imágenes de Docker + el tamaño de la base de datos (reserva 20 GB libres para empezar).
- Windows PowerShell 5.1 (viene con Windows). Si Windows no deja ejecutar los `.ps1`:
  `powershell -ExecutionPolicy Bypass -File .\iniciar.ps1`
- Para la web: Node.js (ya lo usas para `npm run dev`).
- Opcional: arranque automático. En Docker Desktop, Settings > General > "Start Docker Desktop when you sign in".
  Los contenedores llevan `restart: unless-stopped`, así que vuelven solos al arrancar Docker.

## 2. Pasos (de cero)

Abre PowerShell en esta carpeta (`local\` del repositorio):

```powershell
.\iniciar.ps1                              # crea .env con claves aleatorias, descarga las imágenes y arranca todo
notepad .env                               # opcional ahora, necesario para recoger datos: BLIZZARD_CLIENT_ID y BLIZZARD_CLIENT_SECRET
.\crear_de_cero.ps1 -Email tu@correo.com   # tablas, funciones, cron, secretos de Vault y el usuario administrador
```

`crear_de_cero.ps1` (que ejecuta `esquema/crear_de_cero.sh` dentro del contenedor `fyt-db`) aplica 38 archivos en orden (lista en el propio
script y en `esquema/INVENTARIO.md`) y al final enseña las tareas de cron creadas y comprueba que `fyt.token()` falla con un mensaje claro
mientras no haya credenciales de Blizzard. **Es idempotente**: puedes repetirlo (p. ej. tras rellenar `.env` con las credenciales)
sin perder datos. Si `public.hora` ya tiene datos que no creó él (una restauración de la nube) se niega; `-Forzar` lo aplica igualmente.

Credenciales de Blizzard (las pides tú en https://develop.battle.net): `crear_de_cero` las copia de `.env` a Vault sin mostrarlas,
con los nombres `blizzard_client_id` y `blizzard_client_secret`, que es lo que lee `fyt.token()`. Más secretos en Vault: `service_role`
(la clave service_role local, que usa `fyt.publicar_lua`) y `clave_cron`. Para ponerlos a mano: Studio > SQL editor,
`select vault.create_secret('<valor>', 'blizzard_client_id');` (o `vault.update_secret` si ya existe).

`iniciar.ps1` se puede repetir sin miedo. `.\parar.ps1` para; `.\parar.ps1 -BorrarDatos` para y borra todo (pide escribir BORRAR).
Sin PowerShell (Linux, macOS, Git Bash) hay equivalentes: `bash herramientas/generar_env.sh` crea el `.env`, y
`docker exec -e SERVICE_ROLE_KEY -e ADMIN_EMAIL -e BLIZZARD_CLIENT_ID -e BLIZZARD_CLIENT_SECRET -e CLAVE_CRON fyt-db bash /esquema/crear_de_cero.sh`
(con esas variables exportadas) hace lo mismo que `crear_de_cero.ps1`.

### Qué se recoge y cuándo (cron)
Tareas creadas (`select jobname, schedule from cron.job;`). Blizzard publica cada hora hacia el minuto :22. Qué tarea recoge depende de `MODO_RECOGIDA`
en `.env` (sección "De dónde salen los datos"): en modo `cache` (por defecto) es `fyt-ingerir`; en modo `directo` son las cuatro `fyt-procesar-*`.

| tarea | horario (minutos de cada hora) | qué hace |
|---|---|---|
| `fyt-ingerir` (modo `cache`) | cada 5 min | llama a la Edge Function `ingerir`, que procesa en orden las fotos nuevas de la caché de la nube y/o del archivo del PC con `fyt.procesar_foto` y rellena `public.hora` y `fyt.activa` |
| `fyt-procesar-113c`, `-113i`, `-116c`, `-116i` (modo `directo`) | :03 :05 :07 :09 y cada 10 min | `fyt.procesar(casa, tipo)`: baja la foto de Blizzard (`c` commodities, `i` subastas; `If-Modified-Since`: sin foto nueva responde 304) y llama a `fyt.procesar_foto` |
| `fyt-resumen` | cada 10 min en punto | `fyt.refrescar_resumen()` (resumen para la web) |
| `fyt-lua-113`, `fyt-lua-116` | :02 / :04 y cada 10 min | `fyt.publicar_lua(casa)`: sube `113.lua` / `116.lua` al bucket `datos` (solo si hay foto nueva) |
| `fyt-libros` | :01 y cada 10 min | `fyt_aplicar_libros()` (red de seguridad; `subir` ya lo llama) |
| `fyt-compactar` | 04:20 (hora del servidor, UTC) | `fyt.compactar_dias(14, 3650)` |
| `fyt-limpiar` / `fyt-reindex` | 04:40 / 04:50 | limpieza y reindexado |
| `fyt-objetos` | :35 cada hora | fichas y nombres en inglés de objetos nuevos (necesita Blizzard) |

Los horarios y `compactar_dias(14, 3650)` (14 días por hora, 10 años por día) son una propuesta (ver `esquema/INVENTARIO.md`): se cambian en `esquema/cron_inferido.sql` y se repite `crear_de_cero`.
La función Edge `recoger` (fotos crudas a Storage) no se programa en local: la que recoge es la de la nube (modo `cache`) o `fyt.procesar` (modo `directo`).

### De dónde salen los datos
Toda foto, venga de donde venga, acaba en `fyt.procesar_foto(casa, tipo, foto, lm, t)` (el ciclo de vida de las subastas: `fyt.activa`, `public.hora`, ventas...),
que usa `t` (el Last-Modified de la foto) como hora de la foto y **rechaza sin error** una foto igual o anterior a la última de esa fuente: procesar dos veces lo mismo no duplica nada.

**1. Caché en la nube (modo `cache`, el normal).** La nube solo ejecuta la función `recoger` (cada 10 min por fuente: baja de Blizzard y guarda la foto cruda en el
bucket privado `estado`) y la función `archivo` (lista y sirve esos ficheros). Con el PC apagado la nube sigue recogiendo; al volver, `fyt-ingerir` (cada 5 min) llama a
la función local `ingerir`, que mira qué fotos hay posteriores a la última procesada de cada fuente, las baja en orden y las procesa. Se activa poniendo en `.env`
`CACHE_URL` (la dirección de la función `archivo` de la nube, p. ej. `https://<proyecto>.supabase.co/functions/v1/archivo`) y `CACHE_CLAVE` (su `CLAVE_SUBIDA`). Vacías = desactivada.
La nube guarda `FYT_CRUDO_DIAS` días (3): si el PC está parado más tiempo, lo que ya se borró de la nube se recupera del archivo del PC (punto 2).

**2. Archivo del PC.** El programa del PC ya tiene descargadas copias de esos ficheros (`crudo\<fuente>\<día>\<HHMM>.(completa|delta).json.gz`). Pon en `.env`
`ARCHIVO_CARPETA=X:/World of Warcraft/_forever_/ForeverYoshiTrader_Archivo` (la carpeta que contiene `crudo`, con barras normales) y `docker compose up -d`.
Las Edge Functions no pueden leer el disco (corren en un sistema de ficheros virtual), así que la carpeta se monta de solo lectura en el servicio `archivo-pc`
(`volumes/archivo_pc/servidor.py`, un servidor de 80 líneas con el mismo protocolo que `archivo`, solo accesible dentro de la red de Docker) y `ingerir` lo lee por HTTP.
Con la variable vacía se monta una carpeta vacía del repositorio y no pasa nada. La caché y el archivo se unen por (fuente, día, HHMM) sin duplicar; si un fichero está
en los dos se lee del PC.
Para importar el archivo entero (muchos días) sin esperar a las tareas de 5 min: `.\ingerir_todo.ps1` (o `bash herramientas/ingerir_todo.sh`), que repite la llamada hasta que no queda nada.

**Cómo se reconstruye cada foto.** Los ficheros son formato v2: una `completa` (la primera del día, columnas ordenadas por id) y `delta` cada hora (ids que desaparecen +
registros nuevos o cambiados, con `base_lm` = la foto de la que parten). `ingerir` toma la última completa, aplica los deltas encadenados (comprueba `base_lm` y `n_total`)
y vuelve al JSON de Blizzard (`{auctions:[{id,item:{id,...},quantity,buyout|unit_price,bid,time_left}]}`). Si falta un eslabón (un delta cuya base no es la foto anterior), se salta hasta la
siguiente completa y queda anotado en `fyt.ingesta.ultimo_error` y en `fyt.registro`. Un fichero sin `v: 2` solo se admite si es una foto de Blizzard tal cual (`{auctions:[...]}`); otro formato se salta y se anota.
Cada llamada procesa como mucho 3 fotos por fuente y unos 240 s (`?max=` y `?seg=` lo cambian; `?fuente=113i` limita a una; `?seco=1` solo enseña lo pendiente), y la siguiente continúa donde se quedó.
Estado: `select * from fyt.ingesta;` (último lm, último fichero y de dónde vino, nº de fotos, errores) y `fyt.registro` (una fila por llamada con novedades).

**3. Modo directo (sin caché).** Si no quieres depender de la nube: pon `MODO_RECOGIDA=directo` en `.env` (con `BLIZZARD_CLIENT_ID/SECRET` rellenos) y repite
`.\crear_de_cero.ps1 -Email ...` (es idempotente): quita `fyt-ingerir` y crea las cuatro `fyt-procesar-*`, que bajan de Blizzard directamente como antes. Para volver,
`MODO_RECOGIDA=cache` y repetir. Los dos modos escriben en las mismas tablas y se pueden alternar sin perder nada (una foto ya procesada se rechaza).

**Guarda una copia de `.env` fuera del repositorio** (contiene las contraseñas): sin él no se abre una base ya creada.
Nunca se sube a Git (`.gitignore`). Nunca pongas la `SERVICE_ROLE_KEY` en la web ni en el programa del PC.

## 3. Puertos (todos solo en 127.0.0.1)

| dirección | qué es |
|---|---|
| http://localhost:8000 | pasarela API (Envoy): `/rest/v1`, `/auth/v1`, `/storage/v1`, `/functions/v1`, y `/` = Studio (pide usuario y contraseña de `DASHBOARD_*` en `.env`) |
| http://localhost:8025 | Mailpit: bandeja de correo de pruebas (enlace mágico) |
| localhost:54322 | Postgres para DBeaver/psql (usuario `postgres`, contraseña `POSTGRES_PASSWORD` de `.env`) |

Si algún puerto está ocupado, cámbialo en `.env` (`API_GW_HTTP_PORT`, `MAILPIT_HTTP_PORT`, `DB_PORT_HOST`); si cambias el 8000,
cambia también `SUPABASE_PUBLIC_URL` y `API_EXTERNAL_URL`.

## 4. Cómo se entra sin SMTP (enlace mágico)

No hay correo real: GoTrue envía los correos a **Mailpit**, un buzón de pruebas que corre en el compose.

1. En la web (apuntada a local, sección 5) escribes tu email y pulsas enviar el enlace.
2. Abres http://localhost:8025, abres el correo más nuevo y pulsas el enlace.
3. Te devuelve a la web ya con sesión.

Detalles:
- La web usa `shouldCreateUser: false`: el email **tiene que existir ya** en `auth.users`. `crear_de_cero.ps1 -Email ...` crea ese usuario
  (igual que `web_invitar`: `auth.users` + `auth.identities`, sin contraseña) y lo apunta en `fyt.admin`; desde la web, ese administrador invita
  al resto en la pestaña Cuentas. Con la copia de la nube existen los de siempre.
- Sin la web, para obtener una sesión (JWT) desde la línea de comandos: `bash herramientas/sesion_prueba.sh tu@correo.com` (pide el enlace,
  lo lee en Mailpit, lo canjea e imprime el `access_token`).
- GoTrue envía sin usuario ni contraseña SMTP (`SMTP_USER`/`SMTP_PASS` vacíos en `.env`): con ellos exigiría cifrado y Mailpit local no lo tiene.
- `SITE_URL` y la lista de redirecciones admiten `http://localhost:5173/ForeverYoshiTraderClient/` (npm run dev),
  `http://localhost:4173/ForeverYoshiTraderClient/` (npm run preview) y `https://arkioner.github.io/ForeverYoshiTraderClient/`
  (con y sin `/**`). Se cambian en `.env` (`ADDITIONAL_REDIRECT_URLS`) y se aplican con `docker compose up -d`.
- El enlace tiene que abrirse en el mismo navegador/PC. Si entras desde otro navegador, Mailpit sigue siendo `localhost:8025`.
- Mailpit guarda 200 correos y los pierde al borrar el contenedor: da igual, cada enlace se usa al momento.
- No pongas `ENABLE_EMAIL_AUTOCONFIRM=true` ni `DISABLE_SIGNUP=false`: no hace falta y lo abre más de la cuenta.

## 5. Apuntar la web y el programa del PC a local

### La web servida desde este PC (sin GitHub Pages)
El compose trae el servicio `web` (`fyt-web`, `web/Dockerfile`): construye la web con `SUPABASE_PUBLIC_URL` y la `ANON_KEY` de `.env`
y la sirve con nginx en **http://localhost:4173/ForeverYoshiTraderClient/** (puerto `WEB_PORT`, solo 127.0.0.1; esa URL ya está en
`ADDITIONAL_REDIRECT_URLS` para el enlace mágico). Arranca con lo demás (`iniciar.ps1` / `docker compose up -d`). Tras cambiar el código
de la web: `docker compose up -d --build web`. No hace falta Node.js en el PC.

### La web contra local (desarrollo)
`src/config.ts` usa la nube por defecto, pero lee dos variables de Vite si existen. Crea en la raíz del repositorio (no en `local\`) un
`.env.local` (está en `.gitignore`, no se sube):

```
VITE_SUPABASE_URL=http://localhost:8000
VITE_SUPABASE_KEY=<el valor de ANON_KEY de local\.env>
```

(la `ANON_KEY` es pública por diseño; **nunca** pongas ahí la `SERVICE_ROLE_KEY`). Después `npm run dev` y abre
http://localhost:5173/ForeverYoshiTraderClient/ ; o `npm run build` + `npm run preview` (puerto 4173). Pide el enlace con el email del
administrador, ábrelo desde http://localhost:8025 y entras. Sin `.env.local` (o borrándolo) la web vuelve a apuntar a la nube. La web
publicada en GitHub Pages sigue apuntando a la nube: para usar la local abre la web desde tu PC.

### El programa del PC (`descargar.ps1`)
Desde la versión 0.7.0 (carpeta `pc/` del repositorio) el programa lee la URL y las claves de este `local\.env` (`FYT_ENV` en su `config.txt`),
así que no hay nada que editar a mano: ejecuta `instalar_programa_pc.bat` en la raíz del repo. Ver `pc/LEEME.md`.
El addon dentro del juego no cambia nada.

## 6. Qué corre y de dónde sale

Basado en el compose oficial de autoalojamiento de Supabase (`docker/` del repo supabase/supabase, copiado el 2026-12-03).

| servicio | imagen | para qué |
|---|---|---|
| db | `supabase/postgres:17.6.1.136` | Postgres 17 con pg_cron, http, pg_net y Vault. Misma versión mayor que la nube |
| auth | `supabase/gotrue:v2.199.0` | enlace mágico |
| rest | `postgrest/postgrest:v14.18` | `/rest/v1` (RPC y tablas con RLS) |
| storage | `supabase/storage-api:v1.98.7` | buckets `estado` (privado) y `datos` (público). Sin imgproxy |
| functions | `supabase/edge-runtime:v1.79.2` | `recoger`, `subir`, `archivo`, `ingerir` |
| archivo-pc | `python:3.12-alpine` | sirve (solo lectura, solo dentro de la red de Docker) la carpeta `ARCHIVO_CARPETA` a `ingerir` |
| api-gw | `envoyproxy/envoy:v1.39.6` | pasarela (el compose oficial ya no usa Kong por defecto; tiene el alias de red `kong`) |
| meta, studio | `supabase/postgres-meta:v0.100.1`, `supabase/studio:2026.11.30-sha-2135b29` | panel para ver datos |
| mailpit | `axllent/mailpit:v1.27.0` | buzón de correo de pruebas |

Quitados respecto al oficial: realtime, supavisor (pooler) e imgproxy (no se usan). Datos en volúmenes con nombre de Docker:
`fyt-local_db-data` (Postgres) y `fyt-local_storage-data` (Storage). Los comprueba `docker volume ls`.

### Edge Functions (`volumes/functions/<nombre>/index.ts`)
Copiadas de `supabase/functions/{subir,archivo}` y de `recoger` (`/mnt/project-files/.../nube/recoger`). `main/` es el enrutador
del runtime (oficial). Lo que lee cada una con `Deno.env.get` (valores en `.env`, nunca en el repo):

| función | variables |
|---|---|
| `subir` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (las pone el compose), `CLAVE_SUBIDA` |
| `archivo` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CLAVE_SUBIDA` |
| `ingerir` | `SUPABASE_DB_URL`, `CLAVE_CRON` (cabecera `x-clave`), `CACHE_URL`, `CACHE_CLAVE`, `ARCHIVO_URL` (las pone el compose desde `.env`). Se conecta a Postgres directamente (`npm:postgres`) para poder alargar el `statement_timeout`; mientras trabaja manda espacios en blanco para que no caduque la conexión |
| `recoger` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `BLIZZARD_CLIENT_ID`, `BLIZZARD_CLIENT_SECRET`, `CLAVE_CRON`; opcionales `FYT_REGION` (eu), `FYT_RULESET` (1), `FYT_DIAS` (14), `FYT_CRUDO_DIAS` (3) |

`FUNCTIONS_VERIFY_JWT=false` es obligatorio: el programa del PC llama a `subir` y `archivo` solo con la cabecera `x-clave`.
Después de cambiar una función o `.env`: `docker compose up -d` (y `docker compose restart functions` si solo cambiaste el código).

## 7. Restaurar la copia de la nube (opcional: alternativa a crear de cero)

Solo si la nube vuelve a responder y quieres traer el histórico. **No se combina con `crear_de_cero`**: usa la base recién creada
que deja `iniciar.ps1`, sin ejecutar `crear_de_cero.ps1` (que se niega si ya hay datos). Cuando la nube vuelva a responder (hay que liberar disco o ampliarlo en el panel de Supabase, o pedir a soporte que la deje leer):

1. `.\iniciar.ps1` con la base **recién creada** (sin datos).
2. En el panel de Supabase: Connect > **Session pooler** (puerto 5432). Copia el "connection string" y sustituye `[YOUR-PASSWORD]`
   (codifica los símbolos de la contraseña: `@` es `%40`, etc.). La conexión directa suele ser IPv6 y Docker Desktop no la alcanza.
3. `.\restaurar_de_la_nube.ps1`: te lo pide con la entrada oculta, no lo guarda ni lo muestra. Hace la copia con la imagen `postgres:17`
   por la red de Docker, sin escribir nada en disco, en este orden: usuarios, buckets, secretos de Vault, esquemas `public` y `fyt`
   (con datos), URL de la nube cambiada a la local dentro de las funciones, clave `service_role` local y tareas de cron.
4. Mira los errores que enseñe el paso 4/7. Los esperables son avisos de permisos sobre roles que solo existen en la nube.

Se copia: `auth.users`/`auth.identities`, buckets, Vault, `public`, `fyt`, `cron.job`. **No** se copia: archivos de Storage,
secretos de las Edge Functions, sesiones abiertas (vuelves a entrar con el enlace), roles de la nube, histórico de ejecuciones de cron.

**Pasos manuales que quedan**
- `BLIZZARD_CLIENT_ID` / `BLIZZARD_CLIENT_SECRET` en `.env` (para `recoger`). Para `fyt.token()` y el procesado dentro de Postgres, mira
  si las credenciales vinieron en Vault: en Studio > SQL editor, `select name from vault.secrets;` (la `fyt.token()` real de la nube viene en
  la copia y puede usar otros nombres que los `blizzard_client_*` de `crear_de_cero`). Si el cron falla con "faltan credenciales", créalas con `vault.create_secret(...)`.
- Comprobar que los trabajos de cron corren: `select jobname, schedule from cron.job;` y `select * from cron.job_run_details order by start_time desc limit 20;`.
- **Archivos de Storage** (opcional): `datos/113.lua` y `116.lua` los regenera `fyt.publicar_lua` solos. En `estado` están el estado de la
  recogida (se rehace solo) y el archivo `crudo/` de hasta 30 días, que el PC ya descarga a disco con `archivo`. Si quieres traerlo,
  usa el endpoint S3 de Storage de la nube (claves S3 en el panel) y el de local (`http://localhost:8000/storage/v1/s3`, claves
  `S3_PROTOCOL_ACCESS_KEY_*` de `.env`) con `rclone`. No está probado.
- Las tareas de cron copiadas empiezan a correr en cuanto termina la copia. Si pasaron más de 3 h desde la última foto, la primera no
  cuenta ventas (el código lo hace así a propósito).
- No hay copia en la nube y en local a la vez: mientras la nube siga viva seguirá recogiendo por su lado, y las dos se irán separando.

Para repetir desde cero: `.\parar.ps1 -BorrarDatos`, `.\iniciar.ps1` y de nuevo el paso 3.

## 8. Copia de seguridad

`.\copia_de_seguridad.ps1` deja en `local\respaldo\` (en `.gitignore`):
- `bd_AAAAMMDD_HHMMSS.dump`: `pg_dump -Fc` de toda la base.
- `storage_AAAAMMDD_HHMMSS.tar.gz`: archivos del volumen de Storage.

Guarda también `.env` (fuera del repo). Restaurar en una instalación nueva (`iniciar.ps1` primero):

```powershell
docker cp .\respaldo\bd_XXXX.dump fyt-db:/tmp/copia.dump
docker exec fyt-db pg_restore -U supabase_admin -d postgres --no-owner -n public -n fyt --clean --if-exists /tmp/copia.dump
docker exec fyt-db pg_restore -U supabase_admin -d postgres --no-owner --data-only -t auth.users -t auth.identities /tmp/copia.dump
```

No lo he probado; ensáyalo una vez con datos que no te importen. No copies a mano la carpeta del volumen de Docker con la base en marcha
(la copia saldría incoherente). Los volúmenes están dentro del disco virtual de WSL2 de Docker Desktop.
### Copia diaria automática
`.\programar_copia_diaria.ps1` (una sola vez; `-Probar` la lanza además ahora) crea la tarea de Windows
"ForeverYoshiTrader copia diaria": cada noche a las 03:30 (`-Hora` para cambiarlo) ejecuta, sin abrir ventanas
(`copia_diaria_oculta.vbs`), `copia_de_seguridad.ps1 -Diaria`, que deja la copia en `local\respaldo\diaria\`,
conserva las 7 últimas (`-Conservar`) y apunta cada intento en `respaldo\diaria\copias.log`. Las copias a mano de
`respaldo\` no se borran nunca. Si el PC estaba apagado a esa hora, se hace al encenderlo. Necesita Docker Desktop en
marcha (si no, falla y lo apunta en el log). Quitarla: `Unregister-ScheduledTask -TaskName "ForeverYoshiTrader copia diaria" -Confirm:$false`.
Las copias están en el mismo disco que la base: copia de vez en cuando alguna a otro disco o a la nube.

## 9. Limitaciones

- **Solo desde este PC.** Los amigos que suben datos con su `descargar.ps1` siguen apuntando a la nube; no pueden usar esta base.
  No expongas el puerto 8000 a Internet (sin HTTPS, y Studio es de administración).
- **Con el PC apagado, dormido o Docker parado no se procesa nada**: habrá huecos en `public.hora`. Si el hueco supera 3 h, esa foto
  no cuenta ventas. Desactiva la suspensión del PC si quieres recogida continua.
- Sin correo real: el enlace mágico solo se lee en Mailpit.
- Sin copias automáticas. Sin alta disponibilidad. Sin límite de uso de disco: vigila el espacio (`docker system df`).
- Imágenes con versión fija a 2026-12-03: actualizarlas a mano si se quiere (cambia la etiqueta en `docker-compose.yml`; antes, una copia).

## 10. Problemas típicos

| síntoma | qué mirar |
|---|---|
| `iniciar.ps1`: "Docker no responde" | abre Docker Desktop y espera a "Engine running" |
| un contenedor se reinicia | `docker compose logs <servicio>` (db, auth, storage, functions) |
| error de contraseña de Postgres al arrancar tras borrar `.env` | la base ya creada usa las claves antiguas: restaura tu copia de `.env`, o `.\parar.ps1 -BorrarDatos` |
| la web dice que el email no tiene acceso | no existe en `auth.users`: `.\crear_de_cero.ps1 -Email ...` (o invítalo desde Cuentas) |
| `fyt.token()`: "faltan los secretos de Vault blizzard_client_id / blizzard_client_secret" | rellena `BLIZZARD_*` en `.env` y repite `.\crear_de_cero.ps1 -Email ...` |
| `crear_de_cero`: "public.hora ya tiene datos" | la base ya tiene datos de otra restauración; `-Forzar` solo si sabes lo que haces |
| `docker compose up` en una red con proxy que cambia certificados: `functions` se reinicia con "UnknownIssuer" | el runtime no confía en la CA del proxy: monta la CA con un `docker-compose.override.yml` (ver el de prueba en `.gitignore`: `DENO_CERT` y `/etc/ssl/certs/ca-certificates.crt`) |
| no llega el enlace | `docker compose logs auth` (error SMTP), y espera 5 s entre intentos |
| 401 al llamar a `/rest/v1` | la web usa una `SUPABASE_KEY` que no es la `ANON_KEY` de este `.env` |
| `recoger` o el cron no bajan datos (modo `directo`) | credenciales de Blizzard (sección 7) y `cron.job_run_details` |
| Una casa muestra "última foto hace N días" pero el addon recibe datos | `select fuente, errores, ultimo_error, error_en from fyt.ingesta;`. Una fuente (por ejemplo `113i`) puede fallar en cada pasada mientras las demás entran; `ingerir` responde 200 igualmente y el cron no lo ve. Caso de 2026-12-16: `integer out of range` por una oferta a más de 214.748 de oro por unidad; desde entonces `fyt.procesar_foto` deja esos precios como "sin precio". Tras arreglar la causa, `.\ingerir_todo.ps1` importa lo atrasado desde el archivo. |
| `fyt-ingerir` no procesa nada (modo `cache`) | `select * from fyt.ingesta;` (último error), `.\ingerir_todo.ps1`, `docker compose logs functions archivo-pc`; mira que `CACHE_URL`/`CACHE_CLAVE` o `ARCHIVO_CARPETA` estén rellenos y que `CLAVE_CRON` exista en Vault (`clave_cron`) |
| cambias `index.ts` de una función y no se nota | `docker compose restart functions` (el runtime guarda el módulo en caché) |

## 11. Qué se ha probado y qué no

Probado en un Linux con Docker (no en Windows), de principio a fin sobre una base recién creada (`docker compose down -v` + `up` + `crear_de_cero`):
- Arranque de los 9 servicios (todos sanos), `crear_de_cero.sh` completo sin errores (38 archivos), repetido una segunda vez sin errores (idempotente).
- Cron: las 12 tareas existen; `fyt-lua-113` se ejecutó solo y subió `113.lua` al bucket público `datos` (la URL local de `fyt.publicar_lua` y la clave de Vault funcionan).
- Enlace mágico completo con Mailpit (`herramientas/sesion_prueba.sh`) y también desde la web con Playwright; la pantalla de inicio carga sin errores de consola ni respuestas 4xx.
- `herramientas/prueba_de_humo.sh`: 15 RPC de la web, 11 tablas, permisos de `anon`, Edge Functions `subir` y `archivo`, Storage: todo OK.
- Ingesta (`ingerir` + `fyt.procesar_foto`) con fotos sintéticas hechas con las funciones `crudo()`/`delta()` de `recoger`: caché y archivo mezclados, sin duplicar, reanudando entre llamadas,
  un eslabón perdido, formatos antiguos, resultado idéntico a procesar las fotos Blizzard originales directamente, y una foto de 170 000 subastas (~6 s de SQL). Pasa también por la tarea de cron (pg_net).
- Con un servidor Blizzard simulado (solo en la prueba, no está en el repo): `fyt.procesar` con 3 fotos seguidas, `refrescar_resumen`, `publicar_lua`,
  `compactar_dias` y `fyt.lua` funcionan sobre las tablas `public.hora`/`public.dia` deducidas.

**No probado**: los scripts de PowerShell (`iniciar.ps1`, `crear_de_cero.ps1`, etc.: no hay PowerShell aquí; se escribieron para 5.1 y se revisó que no usen sintaxis nueva);
Docker Desktop en Windows (rutas montadas, finales de línea: `.gitattributes` fuerza LF en `.sh`/`.sql`); la recogida real de Blizzard (`fyt.token()` con credenciales y el
formato exacto de su respuesta); el rendimiento con una foto real de ~170 000 subastas; la restauración de la nube. La primera vez, mira `docker compose logs`.
