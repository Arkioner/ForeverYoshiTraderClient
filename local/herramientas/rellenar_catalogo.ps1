<#
.SYNOPSIS
  Pone al día el catálogo de objetos (public.objeto: nombre, icono, calidad...) sin esperar al cron fyt-objetos
  (150 objetos por hora). Útil tras crear o restaurar la base.
.DESCRIPTION
  Llama en bucle, dentro del contenedor fyt-db, a fyt.rellenar_objetos(-Lote) hasta que devuelve 0 (no queda nada) y
  luego a fyt.rellenar_nombres_en(-Lote) igual. Cada objeto son 2-3 peticiones a la API de Blizzard: un lote de 400
  son ~1000 peticiones, muy por debajo del límite de 36 000/hora. Usa el token de Blizzard de Vault (fyt.token()).
  No borra nada. Para como mucho a los -Minutos.
.EXAMPLE
  .\herramientas\rellenar_catalogo.ps1
  .\herramientas\rellenar_catalogo.ps1 -Lote 200 -Minutos 30
#>
param(
  [int]$Lote = 400,
  [int]$Minutos = 90
)
$fin = (Get-Date).AddMinutes($Minutos)

function Invoke-Lotes([string]$funcion) {
  while ((Get-Date) -lt $fin) {
    $sal = docker exec fyt-db psql -X -Atc "set statement_timeout='600s'; select $funcion($Lote)" -U postgres -d postgres 2>&1
    $n = ($sal | Select-Object -Last 1)
    Write-Host ("{0:HH:mm} {1}: {2}" -f (Get-Date), $funcion, $n)
    if ($LASTEXITCODE -ne 0 -or "$n" -notmatch '^\d+$' -or [int]$n -le 0) { break }
  }
}

$consulta = "select count(*) as total, count(*) filter (where estado = 200) as con_ficha, " +
  "(select count(distinct item) from fyt.activa a where not exists (select 1 from public.objeto o where o.id = a.item)) as sin_ficha " +
  "from public.objeto"
Write-Host "Antes:"; docker exec fyt-db psql -X -c $consulta -U postgres -d postgres
Invoke-Lotes 'fyt.rellenar_objetos'
Invoke-Lotes 'fyt.rellenar_nombres_en'
Write-Host "Después:"; docker exec fyt-db psql -X -c $consulta -U postgres -d postgres
