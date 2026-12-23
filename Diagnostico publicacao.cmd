@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy\publicar.ps1" -Acao Diagnosticar %*
set "idg_exit=%ERRORLEVEL%"
if "%~1"=="" pause
exit /b %idg_exit%
