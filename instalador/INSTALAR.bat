@echo off
rem Instalador do servidor no celular (Windows). Conecte o celular pelo cabo com a Depuracao USB ligada.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar-no-celular.ps1" %*
echo.
pause
