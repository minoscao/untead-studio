@echo off
setlocal
cd /d "%~dp0"
set "RUNTIME=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%RUNTIME%" set "RUNTIME=node.exe"
"%RUNTIME%" launch.mjs
if errorlevel 1 (
  echo Please check Node.js 24 is available and port 4173 is free.
  pause
)
endlocal

