<#
.SYNOPSIS
  Copia de seguridad de la base de datos local y de los archivos de Storage, en local\respaldo\.

.DESCRIPTION
  - respaldo\bd_AAAAMMDD_HHMMSS.dump : pg_dump formato personalizado de toda la base (usuarios incluidos).
  - respaldo\storage_AAAAMMDD_HHMMSS.tar.gz : archivos del bucket de Storage (volumen storage-data).
  La carpeta respaldo\ está en .gitignore. Contiene datos de usuarios: no la compartas ni la subas.
  Copia también tu .env a un sitio seguro (sin él no se abre una base ya creada).
  Para restaurar, ver LEEME.md. Compatible con Windows PowerShell 5.1.
#>
$ErrorActionPreference = 'Continue'
Set-Location -Path $PSScriptRoot
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Write-Host "ERROR: no encuentro Docker." -ForegroundColor Red; exit 1 }
$sana = (docker inspect -f '{{.State.Health.Status}}' fyt-db 2>$null)
if ($sana -ne 'healthy') { Write-Host "ERROR: la base local no está en marcha (.\iniciar.ps1)." -ForegroundColor Red; exit 1 }

$dir = Join-Path $PSScriptRoot 'respaldo'
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
$sello = Get-Date -Format 'yyyyMMdd_HHmmss'

# La base: se vuelca dentro del contenedor y se copia el archivo (redirigir binario con PowerShell 5.1 lo corrompería)
docker exec fyt-db pg_dump -U supabase_admin -d postgres -Fc -f /tmp/copia.dump
if ($LASTEXITCODE -ne 0) { Write-Host "ERROR: pg_dump falló." -ForegroundColor Red; exit 1 }
docker cp fyt-db:/tmp/copia.dump (Join-Path $dir "bd_$sello.dump")
$null = docker exec fyt-db rm -f /tmp/copia.dump
if ($LASTEXITCODE -ne 0) { Write-Host "Aviso: no se pudo borrar /tmp/copia.dump del contenedor." -ForegroundColor Yellow }

# Storage: tar del volumen (solo lectura)
docker run --rm -v fyt-local_storage-data:/datos:ro -v "${dir}:/destino" postgres:17 tar czf "/destino/storage_$sello.tar.gz" -C /datos .
if ($LASTEXITCODE -ne 0) { Write-Host "ERROR: no se pudo copiar el volumen de Storage." -ForegroundColor Red; exit 1 }

Write-Host "Copias creadas en $dir :" -ForegroundColor Green
Get-ChildItem $dir | Where-Object { $_.Name -like "*$sello*" } | ForEach-Object { Write-Host ("  " + $_.Name + "  " + [math]::Round($_.Length / 1MB, 1) + " MB") }
