@echo off
chcp 65001 > nul
cd /d "%~dp0"
where py > nul 2>&1 && (py -3 tools\setup.py %*) || (python tools\setup.py %*)
pause
