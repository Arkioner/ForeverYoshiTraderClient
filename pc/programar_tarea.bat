@echo off
rem Programa la descarga/subida de datos de Trader cada 5 minutos, sin ventanas, y la lanza una vez.
set ADDONS=X:\World of Warcraft\_forever_\Interface\AddOns
schtasks /Create /F /SC MINUTE /MO 5 /TN "ForeverYoshiTrader datos" /TR "wscript.exe //B \"%ADDONS%\ForeverYoshiTrader_API\oculto.vbs\""
schtasks /Run /TN "ForeverYoshiTrader datos"
echo.
echo Listo: la tarea "ForeverYoshiTrader datos" corre cada 5 minutos sin abrir ventanas.
pause
