@echo off
rem Instala el programa del PC (carpeta pc\) en la carpeta del addon y vuelve a programar la tarea. No toca config.txt (solo le anade FYT_ENV= si falta).
setlocal
set DEST=X:\World of Warcraft\_forever_\Interface\AddOns\ForeverYoshiTrader_API
set ORIGEN=%~dp0pc

if not exist "%ORIGEN%\descargar.ps1" (
  echo No encuentro %ORIGEN%\descargar.ps1. Ejecuta este .bat desde la raiz del repositorio.
  pause
  exit /b 1
)
if not exist "%DEST%" mkdir "%DEST%"

rem copia de la version anterior (solo la primera vez, para no pisar la 0.6.7 original)
if exist "%DEST%\descargar.ps1" if not exist "%DEST%\descargar.ps1.v067bak" copy /Y "%DEST%\descargar.ps1" "%DEST%\descargar.ps1.v067bak" >nul

for %%F in (descargar.ps1 programar_tarea.bat ForeverYoshiTrader_API.toc) do copy /Y "%ORIGEN%\%%F" "%DEST%\%%F" >nul
rem oculto.vbs solo si falta: el que ya hay es el que lanza la tarea programada y funciona
if not exist "%DEST%\oculto.vbs" copy /Y "%ORIGEN%\oculto.vbs" "%DEST%\oculto.vbs" >nul
if not exist "%DEST%\Ordenes.lua" copy "%ORIGEN%\Ordenes.lua" "%DEST%\Ordenes.lua" >nul

if not exist "%DEST%\config.txt" (
  copy "%ORIGEN%\config.ejemplo.txt" "%DEST%\config.txt" >nul
  echo Creado config.txt de ejemplo: rellena USUARIO y ORDENES_CLAVE si los usas.
) else (
  findstr /B /C:"FYT_ENV=" "%DEST%\config.txt" >nul || (
    echo.>>"%DEST%\config.txt"
    echo FYT_ENV=>>"%DEST%\config.txt"
    echo Anadido FYT_ENV= a config.txt: vacio usa la ruta por defecto del .env del Docker.
  )
)

call "%DEST%\programar_tarea.bat"
endlocal
