@echo off
cd /d "%~dp0"
if exist "%~dp0.artifacts\local-preview\Iniciar placar ao vivo.cmd" (
  call "%~dp0.artifacts\local-preview\Iniciar placar ao vivo.cmd"
) else (
  call pnpm dev
)
exit /b %ERRORLEVEL%
