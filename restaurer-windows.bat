@echo off
rem A lancer si la barre des taches Windows reste cachee, ou si des fenetres ont disparu, apres un arret brutal de Halo.
setlocal
set "HALO="
for /f "usebackq delims=" %%p in (`powershell -NoProfile -Command "(Get-Process halo-desktop -ErrorAction SilentlyContinue | Select-Object -First 1).Path"`) do set "HALO=%%p"
for %%p in ("%~dp0halo-desktop.exe" "%LOCALAPPDATA%\Halo\halo-desktop.exe" "%ProgramFiles%\Halo\halo-desktop.exe" "%~dp0src-tauri\target\release\halo-desktop.exe" "%~dp0src-tauri\target\debug\halo-desktop.exe") do if not defined HALO if exist %%p set "HALO=%%~p"
taskkill /f /im halo-desktop.exe >nul 2>&1
rem Halo sait lui-meme ramener les fenetres qu'il avait rangees hors de l'ecran
if defined HALO start "" /wait "%HALO%" --restaurer
taskkill /f /im explorer.exe >nul 2>&1
start explorer.exe
