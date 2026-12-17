@echo off
setlocal
cd /d "%~dp0"
if not exist "Lean-Windows\service\python.exe" (
  echo Build Lean-Windows first with Build-Lean.ps1
  pause
  exit /b 1
)
"Lean-Windows\service\python.exe" -I -B -X utf8 desktop\phone.py %*
if errorlevel 1 pause
