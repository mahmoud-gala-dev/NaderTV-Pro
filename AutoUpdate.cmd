@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -File ".\AutoUpdate.ps1"
pause
