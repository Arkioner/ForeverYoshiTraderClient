<#
.SYNOPSIS
  Arranca ForeverYoshiTrader en local (Supabase en Docker).

.DESCRIPTION
  1. Comprueba que Docker Desktop está instalado y en marcha.
  2. Crea .env con claves aleatorias si no existe (generar_env.ps1).
  3. docker compose up -d (la primera vez descarga unos 2-3 GB de imágenes).
  4. Espera a que la base de datos esté sana y le aplica esquema\00_extensiones_y_buckets.sql
     (extensiones, buckets de Storage y la clave service_role en Vault).
  5. Enseña las direcciones.

  Se puede ejecutar todas las veces que quieras: no borra nada.
  Compatible con Windows PowerShell 5.1. Si Windows bloquea el script:
    powershell -ExecutionPolicy Bypass -File .\iniciar.ps1
#>
$ErrorActionPreference = 'Continue'   # con 'Stop', PowerShell 5.1 trata como error lo que docker escribe por stderr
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

# ---------------------------------------------------------------- 1. Docker
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Fallar "No encuentro Docker. Instala Docker Desktop (https://www.docker.com/products/docker-desktop/), ábrelo y vuelve a ejecutar esto."
}
$null = docker info 2>&1
if ($LASTEXITCODE -ne 0) {
  Fallar "Docker está instalado pero no responde. Abre Docker Desktop, espera a que diga 'Engine running' y vuelve a ejecutar esto."
}
$null = docker compose version 2>&1
if ($LASTEXITCODE -ne 0) { Fallar "Falta 'docker compose' (viene con Docker Desktop reciente). Actualiza Docker Desktop." }

# ---------------------------------------------------------------- 2. .env
if (-not (Test-Path (Join-Path $PSScriptRoot '.env'))) {
  Write-Host "No hay .env: creo uno con claves aleatorias..." -ForegroundColor Cyan
  & (Join-Path $PSScriptRoot 'generar_env.ps1')
  if (-not (Test-Path (Join-Path $PSScriptRoot '.env'))) { Fallar "No se pudo crear .env" }
  Write-Host ""
}
if (-not (Get-ValorEnv 'BLIZZARD_CLIENT_ID')) {
  Write-Host "Nota: BLIZZARD_CLIENT_ID / BLIZZARD_CLIENT_SECRET están vacíos en .env. Sin ellos la función 'recoger' no baja datos de Blizzard" -ForegroundColor Yellow
  Write-Host "      (las credenciales de la base de datos van en Vault: ver LEEME.md)." -ForegroundColor Yellow
}

# ---------------------------------------------------------------- 3. arrancar
Write-Host "Arrancando contenedores (la primera vez tarda: descarga de imágenes)..." -ForegroundColor Cyan
docker compose up -d
if ($LASTEXITCODE -ne 0) { Fallar "docker compose up falló. Mira el mensaje de arriba (puerto ocupado, falta de memoria, imagen que no baja...)." }

# ---------------------------------------------------------------- 4. esperar a la base de datos
Write-Host "Esperando a la base de datos..." -ForegroundColor Cyan
$sana = $false
for ($i = 0; $i -lt 90; $i++) {
  $estado = (docker inspect -f '{{.State.Health.Status}}' fyt-db 2>$null)
  if ($estado -eq 'healthy') { $sana = $true; break }
  Start-Sleep -Seconds 4
}
if (-not $sana) { Fallar "La base de datos no se puso sana en 6 minutos. Mira: docker compose logs db" }

# Storage crea sus tablas al arrancar: esperar a que existan antes de crear los buckets
$listo = $false
for ($i = 0; $i -lt 60; $i++) {
  $r = (docker exec fyt-db psql -X -At -U supabase_admin -d postgres -c "select (to_regclass('storage.buckets') is not null and to_regclass('auth.users') is not null)" 2>$null)
  if ("$r".Trim() -eq 't') { $listo = $true; break }
  Start-Sleep -Seconds 3
}
if (-not $listo) { Fallar "Storage o Auth no han creado sus tablas. Mira: docker compose logs storage auth" }

# La clave service_role llega al contenedor por variable de entorno (no aparece en la línea de comandos)
$env:SERVICE_ROLE_KEY = Get-ValorEnv 'SERVICE_ROLE_KEY'
docker exec -e SERVICE_ROLE_KEY fyt-db psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres -f /esquema/00_extensiones_y_buckets.sql
$codigo = $LASTEXITCODE
Remove-Item Env:SERVICE_ROLE_KEY -ErrorAction SilentlyContinue
if ($codigo -ne 0) { Fallar "No se pudo aplicar esquema\00_extensiones_y_buckets.sql (mira el error de arriba)." }

# ---------------------------------------------------------------- 5. pasarela
$puerto = Get-ValorEnv 'API_GW_HTTP_PORT'; if (-not $puerto) { $puerto = '8000' }
$puertoMail = Get-ValorEnv 'MAILPIT_HTTP_PORT'; if (-not $puertoMail) { $puertoMail = '8025' }
$puertoDb = Get-ValorEnv 'DB_PORT_HOST'; if (-not $puertoDb) { $puertoDb = '54322' }
$anon = Get-ValorEnv 'ANON_KEY'
$api = $false
for ($i = 0; $i -lt 30; $i++) {
  try {
    $resp = Invoke-WebRequest -UseBasicParsing -Uri "http://localhost:$puerto/auth/v1/health" -Headers @{ apikey = $anon } -TimeoutSec 5
    if ($resp.StatusCode -eq 200) { $api = $true; break }
  } catch { }
  Start-Sleep -Seconds 2
}
if (-not $api) { Write-Host "Aviso: la pasarela aún no responde. Prueba en un minuto; si sigue igual: docker compose ps / docker compose logs api-gw auth" -ForegroundColor Yellow }

Write-Host ""
Write-Host "Todo en marcha." -ForegroundColor Green
Write-Host ""
Write-Host "  API (la web y el programa del PC apuntan aquí):  http://localhost:$puerto"
Write-Host "  Studio (mirar tablas y datos):                    http://localhost:$puerto   (usuario y contraseña: DASHBOARD_* de .env)"
Write-Host "  Correo de pruebas (enlace mágico de entrada):     http://localhost:$puertoMail"
Write-Host "  Postgres (DBeaver/psql, usuario postgres):        localhost:$puertoDb   (contraseña: POSTGRES_PASSWORD de .env)"
Write-Host ""
Write-Host "  Estado de los contenedores:  docker compose ps"
Write-Host "  Parar:                       .\parar.ps1"
Write-Host "  Crear las tablas (primera vez):  .\crear_de_cero.ps1 -Email tu@correo   (camino normal, sin copia de la nube)"
Write-Host "  Copia de la nube (opcional):     .\restaurar_de_la_nube.ps1   (solo con la base recién creada y sin crear_de_cero)"
