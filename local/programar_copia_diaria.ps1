<#
.SYNOPSIS
  Programa en Windows la copia diaria de la base local (tarea "ForeverYoshiTrader copia diaria").

.DESCRIPTION
  Cada noche a la -Hora (03:30 por defecto) ejecuta copia_de_seguridad.ps1 -Diaria sin abrir ventanas:
  deja la copia en local\respaldo\diaria\ y conserva las 7 últimas. Si el PC estaba apagado a esa hora,
  la tarea se lanza en cuanto se pueda. Necesita la sesión de Windows abierta y Docker Desktop en marcha.
  Se puede repetir (reemplaza la tarea). Para quitarla:
    Unregister-ScheduledTask -TaskName "ForeverYoshiTrader copia diaria" -Confirm:$false
  -Probar: además la lanza ahora una vez.
#>
param(
  [string]$Hora = '03:30',
  [switch]$Probar
)
$ErrorActionPreference = 'Stop'
$nombre = 'ForeverYoshiTrader copia diaria'
$vbs = Join-Path $PSScriptRoot 'copia_diaria_oculta.vbs'
$accion = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "//B `"$vbs`"" -WorkingDirectory $PSScriptRoot
$cuando = New-ScheduledTaskTrigger -Daily -At $Hora
$ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 2)
Register-ScheduledTask -TaskName $nombre -Action $accion -Trigger $cuando -Settings $ajustes -Description 'Copia de la base local de ForeverYoshiTrader (local\copia_de_seguridad.ps1 -Diaria)' -Force | Out-Null
Write-Host "Tarea `"$nombre`" programada cada día a las $Hora." -ForegroundColor Green
Write-Host "Copias en $(Join-Path $PSScriptRoot 'respaldo\diaria') (se guardan las 7 últimas; registro en copias.log)."
if ($Probar) { Start-ScheduledTask -TaskName $nombre; Write-Host 'Lanzada una vez ahora; mira copias.log en un par de minutos.' }
