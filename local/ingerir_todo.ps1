<#
.SYNOPSIS
  Llama a la función "ingerir" una y otra vez hasta que no quede nada pendiente (importar el archivo del PC o ponerse al día
  tras muchos días parado).
.DESCRIPTION
  Cada llamada procesa como mucho -Max fotos por fuente y unos 240 segundos de trabajo, para no pasar el límite de las
  Edge Functions. Para cuando una llamada no procesa nada (no queda nada, o hay un error: míralo en fyt.ingesta).
.EXAMPLE
  .\ingerir_todo.ps1
  .\ingerir_todo.ps1 -Fuente 113i -Max 100
#>
param(
  [string]$Fuente = '',
  [int]$Max = 50
)
$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot
function Get-ValorEnv([string]$clave) {
  foreach ($l in (Get-Content -Path (Join-Path $PSScriptRoot '.env') -Encoding UTF8)) {
    if ($l -match ('^' + [regex]::Escape($clave) + '=(.*)$')) { return $Matches[1].Trim().Trim('"') }
  }
  return ''
}
$clave = Get-ValorEnv 'CLAVE_CRON'
$puerto = Get-ValorEnv 'API_GW_HTTP_PORT'; if (-not $puerto) { $puerto = '8000' }
if (-not $clave) { Write-Host "Falta CLAVE_CRON en .env" -ForegroundColor Red; exit 1 }
$filtro = ''; if ($Fuente) { $filtro = "fuente=$Fuente&" }
$url = "http://localhost:$puerto/functions/v1/ingerir?${filtro}max=$Max&seg=240"
while ($true) {
  $r = Invoke-RestMethod -Uri $url -Headers @{ 'x-clave' = $clave } -TimeoutSec 1500
  $total = 0
  foreach ($f in $r.fuentes) {
    $total += [int]$f.procesadas
    Write-Host ("{0}: {1} procesadas, {2} pendientes {3}" -f $f.fuente, $f.procesadas, $f.pendientes, $f.espera)
  }
  if ($total -eq 0) { break }
}
Write-Host "Hecho." -ForegroundColor Green
