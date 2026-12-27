
@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ==========================================
echo DRONEX Homepage Editor Installer
echo ==========================================
echo.
echo Project: %CD%
echo.

node homepage-editor-install.js

echo.
echo ==========================================
echo Script finished. Window will remain open.
echo ==========================================
pause
