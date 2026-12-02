@echo off
setlocal
cd /d "%~dp0"
set "PYTHONDONTWRITEBYTECODE=1"
python -c "import sys; sys.exit(sys.version_info[:2] != (3, 13))" >nul 2>&1
if not errorlevel 1 (
  python -X utf8 backend\launch.py
  exit /b
)
py -3.13 -c "import sys" >nul 2>&1
if not errorlevel 1 (
  py -3.13 -X utf8 backend\launch.py
  exit /b
)
echo Python 3.13 for Windows is required. Install it and add it to PATH, or install the Python Launcher.
exit /b 1
