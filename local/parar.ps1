<#
.SYNOPSIS
  Para ForeverYoshiTrader en local. Los datos se conservan en los volúmenes de Docker.

.DESCRIPTION
  Sin parámetros: docker compose down (quita los contenedores, NO los datos).
  -BorrarDatos: además BORRA los volúmenes (base de datos, archivos de Storage, caché). Pide confirmación escribiendo BORRAR.
                Úsalo para empezar de cero, p. ej. antes de repetir restaurar_de_la_nube.ps1.
  Compatible con Windows PowerShell 5.1.
#>
param(
  [switch]$BorrarDatos
)
$ErrorActionPreference = 'Continue'
Set-Location -Path $PSScriptRoot

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Write-Host "ERROR: no encuentro Docker." -ForegroundColor Red; exit 1 }

if ($BorrarDatos) {
  Write-Host "ATENCIÓN: se va a BORRAR la base de datos local y los archivos de Storage. No se puede deshacer." -ForegroundColor Red
  Write-Host "Si quieres conservar algo, antes ejecuta .\copia_de_seguridad.ps1"
  $r = Read-Host "Escribe BORRAR para continuar"
  if ($r -cne 'BORRAR') { Write-Host "Cancelado. No se ha borrado nada."; exit 0 }
  docker compose down -v
} else {
  docker compose down
}
if ($LASTEXITCODE -ne 0) { Write-Host "ERROR: docker compose down falló." -ForegroundColor Red; exit 1 }
if ($BorrarDatos) { Write-Host "Parado y datos borrados. Con .\iniciar.ps1 empiezas de cero (el .env se conserva)." -ForegroundColor Green }
else { Write-Host "Parado. Los datos siguen en los volúmenes: .\iniciar.ps1 los recupera." -ForegroundColor Green }
