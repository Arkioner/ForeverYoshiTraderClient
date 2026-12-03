<#
.SYNOPSIS
  Copia a la base local los datos de la nube (Supabase) de ForeverYoshiTrader.

.DESCRIPTION
  Pide por teclado el "connection string" de la base de la nube (no se muestra, no se guarda en ningún archivo,
  no aparece en la línea de comandos). Lo recibe solo un contenedor temporal postgres:17 que lee la nube con
  pg_dump/psql y escribe en la base local por la red de Docker, sin pasar nada por disco. Ver herramientas\restaurar.sh.

  SE COPIA:      usuarios de la web (auth.users, auth.identities), definición de buckets, secretos de Vault (menos la
                 clave service_role, que se rehace con la local), esquemas public y fyt completos (tablas, datos,
                 funciones, políticas, triggers, permisos) y las tareas de pg_cron (con la URL de la nube cambiada a la local).
  NO SE COPIA:   archivos de Storage (se copian aparte, ver LEEME.md), secretos de las Edge Functions (van en .env),
                 sesiones iniciadas (hay que volver a entrar con el enlace mágico), roles y contraseñas de la nube.

  Requisitos: Docker en marcha, .\iniciar.ps1 ya ejecutado y la base local RECIÉN CREADA (sin datos).
  Para repetirlo: .\parar.ps1 -BorrarDatos y .\iniciar.ps1 otra vez.

  Connection string: en el panel de Supabase, Connect > "Session pooler" (puerto 5432):
    postgresql://postgres.<ref>:<contraseña>@aws-0-<región>.pooler.supabase.com:5432/postgres
  Si la contraseña tiene símbolos (@ : / ? # % ...), tienes que escribirlos codificados (%40, %3A, ...).
  La conexión directa (db.<ref>.supabase.co) suele ser solo IPv6 y Docker Desktop no la alcanza: usa el pooler.

  Compatible con Windows PowerShell 5.1.
#>
param(
  # URL pública del proyecto en la nube: se sustituye por la local dentro de funciones y tareas de cron
  [string]$UrlNube = 'https://epudjyptckzvhganqtsx.supabase.co',
  # Cómo ve la base local a la pasarela (nombre del servicio dentro de la red de Docker)
  [string]$UrlLocal = 'http://api-gw:8000'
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

# ---------------------------------------------------------------- comprobaciones
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Fallar "No encuentro Docker." }
$null = docker info 2>&1
if ($LASTEXITCODE -ne 0) { Fallar "Docker no responde. Abre Docker Desktop." }
if (-not (Test-Path (Join-Path $PSScriptRoot '.env'))) { Fallar "No hay .env. Ejecuta primero .\iniciar.ps1" }
$sana = (docker inspect -f '{{.State.Health.Status}}' fyt-db 2>$null)
if ($sana -ne 'healthy') { Fallar "La base local no está en marcha. Ejecuta primero .\iniciar.ps1" }
if (-not (Test-Path (Join-Path $PSScriptRoot 'herramientas\restaurar.sh'))) { Fallar "Falta herramientas\restaurar.sh" }

Write-Host "Vas a copiar la nube a la base LOCAL (que debe estar recién creada, sin datos)." -ForegroundColor Cyan
Write-Host "Se copia: usuarios, buckets, secretos de Vault, esquemas public y fyt con sus datos, y las tareas de cron."
Write-Host "No se copia: archivos de Storage, secretos de las Edge Functions, sesiones iniciadas."
Write-Host "Las tareas de cron copiadas EMPEZARÁN A CORRER en local en cuanto termine."
Write-Host ""
$ok = Read-Host "Escribe SI para continuar"
if ($ok -cne 'SI') { Write-Host "Cancelado. No se ha tocado nada."; exit 0 }

# ---------------------------------------------------------------- connection string (nunca se muestra ni se guarda)
Write-Host ""
$segura = Read-Host "Pega el connection string de la nube (no se verá lo que escribes)" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura)
try { $uri = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
$segura.Dispose()
if (-not $uri -or $uri -notmatch '^postgres(ql)?://') {
  $uri = $null
  Fallar "Eso no parece un connection string (debe empezar por postgresql://)."
}

# ---------------------------------------------------------------- ejecutar en un contenedor temporal
$ruta = Join-Path $PSScriptRoot 'herramientas'
$codigo = 1
try {
  # Las variables solo existen en este proceso y se pasan al contenedor por nombre (-e NOMBRE): su valor no sale en ninguna línea de comandos
  $env:NUBE_URI    = $uri
  $env:LOCAL_PASS  = Get-ValorEnv 'POSTGRES_PASSWORD'
  $env:SERVICE_KEY = Get-ValorEnv 'SERVICE_ROLE_KEY'
  $env:URL_NUBE    = $UrlNube
  $env:URL_LOCAL   = $UrlLocal
  Write-Host ""
  Write-Host "Ejecutando la copia (la primera vez descarga la imagen postgres:17)..." -ForegroundColor Cyan
  docker run --rm --network fyt-local-red `
    -e NUBE_URI -e LOCAL_PASS -e SERVICE_KEY -e URL_NUBE -e URL_LOCAL `
    -v "${ruta}:/h:ro" `
    postgres:17 bash -c "tr -d '\r' < /h/restaurar.sh > /tmp/r.sh && bash /tmp/r.sh"
  $codigo = $LASTEXITCODE
}
finally {
  foreach ($v in 'NUBE_URI', 'LOCAL_PASS', 'SERVICE_KEY', 'URL_NUBE', 'URL_LOCAL') { Remove-Item "Env:$v" -ErrorAction SilentlyContinue }
  $uri = $null
}

if ($codigo -ne 0) { Fallar "La copia se interrumpió (código $codigo). Lee el mensaje de arriba. Para repetirla desde cero: .\parar.ps1 -BorrarDatos y .\iniciar.ps1." }

Write-Host ""
Write-Host "Copia terminada." -ForegroundColor Green
Write-Host "Pasos manuales que quedan (detalle en LEEME.md):"
Write-Host "  1. Archivos de Storage (opcional): las fotos 'crudo' del bucket estado, si las quieres en local."
Write-Host "  2. Credenciales de Blizzard: en .env (BLIZZARD_*) para la función recoger, y en Vault si fyt.token() las lee de ahí."
Write-Host "  3. Apuntar la web (src\config.ts) y el programa del PC (descargar.ps1) a http://localhost:8000"
Write-Host "  4. Entrar en la web con tu email: el enlace mágico llega a http://localhost:8025"
