@echo off
cd /d "%~dp0"
.venv\Scripts\python.exe start_orbit.py
if errorlevel 1 pause
