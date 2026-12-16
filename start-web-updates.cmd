@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

set "APP_ROOT=%~dp0"
set "APP_ROOT=%APP_ROOT:~0,-1%"
set "PORTABLE_NGINX=%APP_ROOT%\.runtime\nginx-bin\nginx.exe"

rem 优先使用显式指定的 Nginx；否则使用项目内便携版，没有便携版时自动下载。
if defined NGINX_EXE if not exist "%NGINX_EXE%" set "NGINX_EXE="
if not defined NGINX_EXE if exist "%PORTABLE_NGINX%" set "NGINX_EXE=%PORTABLE_NGINX%"
if not defined NGINX_EXE (
    echo 未找到便携版 Nginx，正在自动下载到 .runtime\nginx-bin ...
    powershell -NoProfile -ExecutionPolicy Bypass -File "%APP_ROOT%\scripts\ensure-nginx.ps1"
    if exist "%PORTABLE_NGINX%" set "NGINX_EXE=%PORTABLE_NGINX%"
)

rem 离线或下载失败时，回退到本机已有的 Nginx。
if not defined NGINX_EXE for %%F in ("D:\nginx-1.22.1\nginx.exe" "D:\nginx\nginx.exe" "C:\nginx\nginx.exe") do if not defined NGINX_EXE if exist "%%~F" set "NGINX_EXE=%%~F"
if not defined NGINX_EXE for /d %%D in ("D:\nginx-*" "C:\nginx-*") do if not defined NGINX_EXE if exist "%%~fD\nginx.exe" set "NGINX_EXE=%%~fD\nginx.exe"
if not defined NGINX_EXE (
    echo 未找到可用的 nginx.exe。请检查网络后重试，或设置 NGINX_EXE 指向已有的 nginx.exe。
    pause
    exit /b 1
)

set "PREFIX=%APP_ROOT%\.runtime\nginx"
set "NGINX_PREFIX=%PREFIX:\=/%"
set "NGINX_CONFIG=%APP_ROOT:\=/%/scripts/nginx-web-updates.conf"
if not exist "%PREFIX%\logs" mkdir "%PREFIX%\logs"
if not exist "%PREFIX%\temp" mkdir "%PREFIX%\temp"

rem 已有原生 Nginx 在运行时直接提示，避免重复启动。
set "NGINX_PID="
set "NGINX_RUNNING="
if exist "%PREFIX%\logs\web-updates.pid" (
    set /p NGINX_PID=<"%PREFIX%\logs\web-updates.pid"
)
if defined NGINX_PID (
    tasklist /FI "PID eq %NGINX_PID%" 2>nul | findstr /i "nginx.exe" >nul
    if not errorlevel 1 set "NGINX_RUNNING=1"
)
if defined NGINX_RUNNING (
    echo 更新源已在运行（PID %NGINX_PID%）：http://192.168.0.107:7011/windows/stable/
    echo 如需重启，请先运行 stop-web-updates.cmd。
    exit /b 0
)

"%NGINX_EXE%" -p "%NGINX_PREFIX%" -c "%NGINX_CONFIG%" -t
if errorlevel 1 (
    echo Nginx 配置检查失败，请查看 .runtime\nginx\logs\web-updates-error.log
    pause
    exit /b 1
)

if not exist "web-distribution\windows\stable\latest.json" (
    echo 提示：web-distribution\windows\stable\latest.json 还不存在，访问清单会返回 404。
)

rem 独立隐藏窗口运行，短暂等待以捕获端口占用等启动错误。
powershell -NoProfile -Command "$ErrorActionPreference = 'Stop'; $q = [char]34; $p = Start-Process -FilePath $env:NGINX_EXE -ArgumentList ('-p ' + $q + $env:NGINX_PREFIX + $q + ' -c ' + $q + $env:NGINX_CONFIG + $q) -WindowStyle Hidden -PassThru; if ($p.WaitForExit(1500)) { exit 1 }"
if errorlevel 1 (
    echo Nginx 后台启动失败，请查看 .runtime\nginx\logs\web-updates-error.log
    pause
    exit /b 1
)
echo 更新源已在后台运行：http://192.168.0.107:7011/windows/stable/
echo 本机健康检查：http://127.0.0.1:7011/healthz
echo 如需停止，请运行 stop-web-updates.cmd。
exit /b 0
