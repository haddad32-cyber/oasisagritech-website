@echo off
setlocal
pushd "%~dp0"
where py >nul 2>nul
if errorlevel 1 goto python
py -3 ptadsp.py
goto done
:python
python ptadsp.py
:done
if errorlevel 1 pause
popd
