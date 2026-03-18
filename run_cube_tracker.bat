@echo off
echo ============================================================
echo   GAN i Carry3 Cube Tracker
echo ============================================================
echo.
echo   Twist your cube to wake it up!
echo   Press any key when ready...
pause > nul
echo.
cd /d "%~dp0"
python -u gan_cube_live.py
echo.
echo   Press any key to exit...
pause > nul



