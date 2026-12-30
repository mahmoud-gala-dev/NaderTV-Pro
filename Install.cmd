@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -File ".\Install.ps1"
pause
