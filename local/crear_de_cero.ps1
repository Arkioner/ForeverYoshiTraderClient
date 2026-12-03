<#
.SYNOPSIS
  Crea toda la base de datos de ForeverYoshiTrader desde cero (sin copia de la nube) en la pila local.

.DESCRIPTION
  Aplica, dentro del contenedor fyt-db, esquema\crear_de_cero.sh: extensiones y buckets, los objetos deducidos
  (esquema\huecos_inferidos.sql), los .sql de esquema\nube\ y de ..\supabase\ en su orden, los secretos de Vault, las
  tareas de cron (esquema\cron_inferido.sql) y el usuario administrador de la web.

  Hace falta Docker en marcha y .\iniciar.ps1 ya ejecutado (pila arrancada, base sana).

  Credenciales de Blizzard: si BLIZZARD_CLIENT_ID y BLIZZARD_CLIENT_SECRET están rellenos en .env se guardan en Vault
  (secretos blizzard_client_id y blizzard_client_secret, que lee fyt.token()). No se muestran. Si no, la recogida no
  empieza hasta que las pongas: edita .env y repite este script (es idempotente) o créalas a mano (LEEME.md).

  El email del administrador NO se escribe en ningún archivo: se pasa por parámetro (-Email) o se pregunta.

  Se puede repetir sin borrar datos. Si public.hora ya tiene datos que no creó este script (p. ej. restauraste la nube),
  se niega; -Forzar lo aplica igualmente (sobrescribe fyt.token() y otras funciones).

  Compatible con Windows PowerShell 5.1.
#>
param(
  [string]$Email = '',
  [switch]$Forzar
)
$ErrorActionPreference = 'Continue'
Set-Location -Path $PSScriptRoot

function Fallar([string]$mensaje) {
  Write-Host ""
  Write-Host "ERROR: $mensaje" -ForegroundColor Red
  exit 1
}
function Get-ValorEnv([string]$clave) {
  $f = Join-Path $PSScriptRoot '.env'
  if (-not (Test-Path $f)) { return '' }
  foreach ($l in (Get-Content -Path $f -Encoding UTF8)) {
    if ($l -match ('^' + [regex]::Escape($clave) + '=(.*)$')) { return $Matches[1].Trim().Trim('"') }
  }
  return ''
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Fallar "No encuentro Docker." }
$null = docker info 2>&1
if ($LASTEXITCODE -ne 0) { Fallar "Docker no responde. Abre Docker Desktop." }
if (-not (Test-Path (Join-Path $PSScriptRoot '.env'))) { Fallar "No hay .env. Ejecuta primero .\iniciar.ps1" }
$sana = (docker inspect -f '{{.State.Health.Status}}' fyt-db 2>$null)
if ($sana -ne 'healthy') { Fallar "La base local no está en marcha. Ejecuta primero .\iniciar.ps1" }
if (-not (Test-Path (Join-Path $PSScriptRoot 'esquema\crear_de_cero.sh'))) { Fallar "Falta esquema\crear_de_cero.sh" }
# El compose monta ..\supabase en /supabase: si la base se creó con un compose antiguo, el contenedor no lo tiene
$null = docker exec fyt-db test -d /supabase 2>&1
if ($LASTEXITCODE -ne 0) { Fallar "El contenedor fyt-db no tiene montada la carpeta ..\supabase. Ejecuta .\iniciar.ps1 (recrea el contenedor con el compose nuevo) y repite." }

if (-not $Email) { $Email = Read-Host "Email del administrador de la web (recibirá el enlace mágico)" }
$Email = $Email.Trim()
if ($Email -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') { Fallar "El email '$Email' no parece válido." }

$vars = @{
  'SERVICE_ROLE_KEY'       = (Get-ValorEnv 'SERVICE_ROLE_KEY')
  'CLAVE_CRON'             = (Get-ValorEnv 'CLAVE_CRON')
  'BLIZZARD_CLIENT_ID'     = (Get-ValorEnv 'BLIZZARD_CLIENT_ID')
  'BLIZZARD_CLIENT_SECRET' = (Get-ValorEnv 'BLIZZARD_CLIENT_SECRET')
  'MODO_RECOGIDA'          = (Get-ValorEnv 'MODO_RECOGIDA')
  'ADMIN_EMAIL'            = $Email
}
if (-not $vars['SERVICE_ROLE_KEY']) { Fallar "Falta SERVICE_ROLE_KEY en .env" }
if ($Forzar) { $vars['FORZAR'] = '1' }

# Los secretos llegan al contenedor por variables de entorno de este proceso (docker exec -e NOMBRE, sin valor en la línea de comandos)
$argumentos = @('exec')
foreach ($k in $vars.Keys) {
  if ($vars[$k]) { Set-Item -Path ("Env:" + $k) -Value $vars[$k]; $argumentos += @('-e', $k) }
}
$argumentos += @('fyt-db', 'bash', '/esquema/crear_de_cero.sh')
Write-Host "Creando la base de datos desde cero (unos segundos)..." -ForegroundColor Cyan
& docker @argumentos
$codigo = $LASTEXITCODE
foreach ($k in $vars.Keys) { Remove-Item -Path ("Env:" + $k) -ErrorAction SilentlyContinue }
if ($codigo -ne 0) { Fallar "crear_de_cero falló (mira el mensaje de arriba). Cada archivo se aplica por separado: puedes corregir y repetir (es idempotente)." }

$puerto = Get-ValorEnv 'API_GW_HTTP_PORT'; if (-not $puerto) { $puerto = '8000' }
$puertoMail = Get-ValorEnv 'MAILPIT_HTTP_PORT'; if (-not $puertoMail) { $puertoMail = '8025' }
Write-Host ""
Write-Host "Hecho." -ForegroundColor Green
Write-Host "  - Para entrar en la web: arráncala contra local (LEEME.md, sección 'La web contra local'), pide el enlace con $Email"
Write-Host "    y ábrelo desde el correo de pruebas: http://localhost:$puertoMail"
if (-not $vars['BLIZZARD_CLIENT_ID']) {
  Write-Host "  - Faltan las credenciales de Blizzard: ponlas en .env (BLIZZARD_CLIENT_ID / BLIZZARD_CLIENT_SECRET) y repite .\crear_de_cero.ps1 -Email $Email" -ForegroundColor Yellow
}
