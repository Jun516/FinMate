@echo off
setlocal
pushd "%~dp0"
title FinMate
call npm.cmd start
if errorlevel 1 pause
popd
endlocal
