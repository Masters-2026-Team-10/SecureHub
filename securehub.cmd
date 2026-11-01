@echo off
rem Compatibility shim for cmd.exe.
rem The maintained launcher is scripts\local_setup\securehub.ps1; this file only
rem forwards arguments to it with the execution-policy bypass that Windows
rem PowerShell needs on a default (Restricted) machine.
setlocal
set "LAUNCHER=%~dp0scripts\local_setup\securehub.ps1"
if not exist "%LAUNCHER%" (
  echo Cannot find "%LAUNCHER%". >&2
  exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%LAUNCHER%" %*
exit /b %ERRORLEVEL%
