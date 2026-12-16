@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

set "APP_ROOT=%~dp0"
set "APP_ROOT=%APP_ROOT:~0,-1%"
set "PID_FILE=%APP_ROOT%\.runtime\nginx\logs\web-updates.pid"

set "NGINX_PID="
if exist "%PID_FILE%" set /p NGINX_PID=<"%PID_FILE%"
if not defined NGINX_PID (
    echo 更新源没有运行。
    pause
    exit /b 0
)
tasklist /FI "PID eq %NGINX_PID%" 2>nul | findstr /i "nginx.exe" >nul
if errorlevel 1 (
    del "%PID_FILE%" >nul 2>nul
    echo 更新源没有运行。
    pause
    exit /b 0
)
taskkill /PID %NGINX_PID% /T /F >nul
if errorlevel 1 (
    echo 停止更新源失败，请手动结束进程 %NGINX_PID%。
) else (
    del "%PID_FILE%" >nul 2>nul
    echo 已停止 Nginx 更新源。
)
pause
