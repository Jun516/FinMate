@echo off
setlocal
pushd "%~dp0"
title FinMate
call npm.cmd run desktop
if errorlevel 1 pause
popd
endlocal
