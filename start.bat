@echo off
setlocal
cd /d "%~dp0"
set "PL_PY=%~dp0.venv\Scripts\python.exe"
where npm.cmd >nul 2>nul || (
  echo Install Node.js with npm before starting PaperLens.
  pause
  exit /b 1
)
if not exist "%PL_PY%" (
  where py.exe >nul 2>nul
  if errorlevel 1 (python -m venv .venv) else (py -3 -m venv .venv)
  if errorlevel 1 goto :failed
)
"%PL_PY%" -c "import pymupdf, fastapi, uvicorn, httpx, multipart" >nul 2>nul
if errorlevel 1 (
  "%PL_PY%" -m pip install -r backend\requirements.txt
  if errorlevel 1 goto :failed
)
if not exist "frontend\node_modules\.bin\vite.cmd" (
  pushd frontend
  call npm.cmd ci
  if errorlevel 1 (
    popd
    goto :failed
  )
  popd
)
start "PaperLens API" "%PL_PY%" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
start "PaperLens Web" /D "%~dp0frontend" cmd /k npm.cmd run dev
"%PL_PY%" scripts\open_local.py
if errorlevel 1 goto :failed
exit /b 0
:failed
echo PaperLens could not start. Check the terminal output and README.
pause
exit /b 1
