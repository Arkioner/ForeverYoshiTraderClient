# ForeverYoshiTrader en local (Supabase en Docker)

Esto levanta en tu PC con Windows lo mismo que tenías en la nube de Supabase: base de datos Postgres 17 con sus tareas
(pg_cron), inicio de sesión con enlace mágico, API REST, Storage (buckets `estado` y `datos`) y las Edge Functions
`recoger`, `subir` y `archivo`. Además trae Studio, un panel para mirar las tablas.

Solo funciona desde este PC (todo escucha en `127.0.0.1`). Con el PC apagado, o con Docker parado, no se recoge nada.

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

## 2. Pasos

Abre PowerShell en esta carpeta (`local\` del repositorio):

```powershell
.\iniciar.ps1                 # crea .env con claves aleatorias, descarga las imágenes y arranca todo
.\restaurar_de_la_nube.ps1    # solo cuando la nube vuelva a responder: copia los datos (ver sección 7)
```

`iniciar.ps1` se puede repetir sin miedo. `.\parar.ps1` para; `.\parar.ps1 -BorrarDatos` para y borra todo (pide escribir BORRAR).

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
- La web usa `shouldCreateUser: false`: el email **tiene que existir ya** en `auth.users`. Con la copia de la nube existen los de siempre.
  En una instalación sin copia, crea la primera cuenta en Studio: Authentication > Users > Add user, marcando "Auto Confirm User".
  La primera cuenta no es administradora automáticamente: añade su id a `fyt.admin` (`insert into fyt.admin values ('<uuid>')`).
- `SITE_URL` y la lista de redirecciones admiten `http://localhost:5173/ForeverYoshiTraderClient/` (npm run dev),
  `http://localhost:4173/ForeverYoshiTraderClient/` (npm run preview) y `https://arkioner.github.io/ForeverYoshiTraderClient/`
  (con y sin `/**`). Se cambian en `.env` (`ADDITIONAL_REDIRECT_URLS`) y se aplican con `docker compose up -d`.
- El enlace tiene que abrirse en el mismo navegador/PC. Si entras desde otro navegador, Mailpit sigue siendo `localhost:8025`.
- Mailpit guarda 200 correos y los pierde al borrar el contenedor: da igual, cada enlace se usa al momento.
- No pongas `ENABLE_EMAIL_AUTOCONFIRM=true` ni `DISABLE_SIGNUP=false`: no hace falta y lo abre más de la cuenta.

## 5. Apuntar la web y el programa del PC a local

### La web (`src/config.ts`)
Hoy tiene la URL y la clave publicable de la nube. Para local cambia las dos constantes:

```ts
export const SUPABASE_URL = 'http://localhost:8000';
export const SUPABASE_KEY = '<el valor de ANON_KEY de local\.env>';   // es pública por diseño (es la "anon")
```

y arranca con `npm run dev` (http://localhost:5173/ForeverYoshiTraderClient/) o `npm run build` + `npm run preview` (puerto 4173).
Para no subir esto a GitHub por accidente: `git update-index --skip-worktree src/config.ts` (se deshace con `--no-skip-worktree`).
La web publicada en GitHub Pages sigue apuntando a la nube: para usar la local abre la web desde tu PC.

### El programa del PC (`descargar.ps1`)
El script del programa del PC (el de la tarea programada, p. ej. el de `instalar-0.6.7`) tiene la dirección de la nube escrita en
varios sitios (la bajada de `113.lua`/`116.lua`, `functions/v1/subir`, `functions/v1/archivo`, `rest/v1/rpc/ordenes_addon`) y la clave
publicable en la cabecera `apikey`. Cambia todas las apariciones (haz antes una copia del archivo):

```powershell
$f = 'C:\ruta\a\descargar.ps1'
Copy-Item $f "$f.nube"
$t = [IO.File]::ReadAllText($f)
$t = $t.Replace('https://epudjyptckzvhganqtsx.supabase.co', 'http://localhost:8000')
$t = $t.Replace('sb_publishable_OFeBdQOOoQgK8MWM2Jeq3A_HWhKaneA', '<ANON_KEY de local\.env>')
[IO.File]::WriteAllText($f, $t, (New-Object System.Text.UTF8Encoding($true)))
```

En el `config.txt` del programa: `CLAVE_SUBIDA=` debe valer lo mismo que `CLAVE_SUBIDA` de `local\.env` (se generó una nueva).
`ORDENES_CLAVE` sigue valiendo si restauraste la nube (las claves personales vienen en `fyt.clave_addon`).
El addon dentro del juego no cambia nada.

## 6. Qué corre y de dónde sale

Basado en el compose oficial de autoalojamiento de Supabase (`docker/` del repo supabase/supabase, copiado el 2026-12-03).

| servicio | imagen | para qué |
|---|---|---|
| db | `supabase/postgres:17.6.1.136` | Postgres 17 con pg_cron, http, pg_net y Vault. Misma versión mayor que la nube |
| auth | `supabase/gotrue:v2.199.0` | enlace mágico |
| rest | `postgrest/postgrest:v14.18` | `/rest/v1` (RPC y tablas con RLS) |
| storage | `supabase/storage-api:v1.98.7` | buckets `estado` (privado) y `datos` (público). Sin imgproxy |
| functions | `supabase/edge-runtime:v1.79.2` | `recoger`, `subir`, `archivo` |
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
| `recoger` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `BLIZZARD_CLIENT_ID`, `BLIZZARD_CLIENT_SECRET`, `CLAVE_CRON`; opcionales `FYT_REGION` (eu), `FYT_RULESET` (1), `FYT_DIAS` (14), `FYT_CRUDO_DIAS` (3) |

`FUNCTIONS_VERIFY_JWT=false` es obligatorio: el programa del PC llama a `subir` y `archivo` solo con la cabecera `x-clave`.
Después de cambiar una función o `.env`: `docker compose up -d` (y `docker compose restart functions` si solo cambiaste el código).

## 7. Restaurar la copia de la nube

Cuando la nube vuelva a responder (hay que liberar disco o ampliarlo en el panel de Supabase, o pedir a soporte que la deje leer):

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
  si las credenciales vinieron en Vault: en Studio > SQL editor, `select name from vault.secrets;` (no se sabe qué nombres usa `fyt.token()`
  porque su SQL no está en el repo; ver `esquema/INVENTARIO.md`). Si el cron falla con "faltan credenciales", créalas con `vault.create_secret(...)`.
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
Programa la copia (Programador de tareas de Windows) a diario si quieres tener algo en lo que apoyarte.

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
| la web dice que el email no tiene acceso | no existe en `auth.users`: restaura la nube o crea el usuario en Studio |
| no llega el enlace | `docker compose logs auth` (error SMTP), y espera 5 s entre intentos |
| 401 al llamar a `/rest/v1` | la web usa una `SUPABASE_KEY` que no es la `ANON_KEY` de este `.env` |
| `recoger` o el cron no bajan datos | credenciales de Blizzard (sección 7) y `cron.job_run_details` |

## 11. Qué se ha probado y qué no (preparación hecha sin Docker en marcha)

Probado: `docker compose config` con un `.env` de prueba; sintaxis del script de restauración (`bash -n`); que las etiquetas de imagen existen
en Docker Hub. **No probado**: arranque real, el enlace mágico con Mailpit, los scripts de PowerShell (sin PowerShell para validarlos),
la restauración, ni las Edge Functions en el runtime local. La primera vez, ve paso a paso y mira `docker compose logs`.
