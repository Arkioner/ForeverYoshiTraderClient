@echo off
rem Para todo ForeverYoshiTrader en Docker. NO borra datos: la base sigue en los volumenes de Docker.
setlocal
cd /d "%~dp0local"
echo == Parando Docker (los datos se conservan)
docker compose stop
if errorlevel 1 (
  echo ERROR: no se ha podido parar. Esta Docker Desktop abierto?
  pause
  exit /b 1
)
echo Parado. Para volver a levantarlo: arrancar.bat
echo Mientras este parado no se recogen fotos de Blizzard: al arrancar, la cache de la nube rellena lo que falte ^(hasta 30 dias^).
pause
