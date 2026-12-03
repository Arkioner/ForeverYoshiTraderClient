@echo off
rem Actualiza el repo y levanta todo ForeverYoshiTrader (base, API, funciones, web) en Docker.
rem Docker Desktop tiene que estar abierto.
setlocal
cd /d "%~dp0"
echo == Actualizando el repo (git pull)
git pull --ff-only
if errorlevel 1 (
  echo AVISO: git pull no ha podido actualizar ^(cambios locales o sin red^). Se arranca con lo que hay.
)
echo.
echo == Levantando Docker
cd local
powershell -NoProfile -ExecutionPolicy Bypass -File ".\iniciar.ps1"
if errorlevel 1 goto fallo
rem Recoge los cambios del repo en funciones y web (los archivos montados no se recargan solos)
docker compose restart functions >nul
docker compose up -d --build web
if errorlevel 1 goto fallo
echo.
echo Listo.
echo   Web:    http://localhost:4173/ForeverYoshiTraderClient/
echo   Studio: http://localhost:8000
echo   Correo (enlace de entrada): http://localhost:8025
start "" "http://localhost:4173/ForeverYoshiTraderClient/"
pause
exit /b 0
:fallo
echo.
echo ERROR: algo no ha arrancado. Mira el mensaje de arriba.
pause
exit /b 1
