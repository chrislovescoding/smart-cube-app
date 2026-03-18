@echo off
echo ============================================================
echo   CubeFlow - Smart Speedcube Timer
echo ============================================================
echo.
echo   Starting local server...
echo   Open Chrome or Edge and go to: http://localhost:8443
echo.
echo   Press Ctrl+C to stop the server
echo ============================================================
echo.
cd /d "%~dp0"
python serve.py
pause



