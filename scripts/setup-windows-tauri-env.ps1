# NovaRTCWeb Tauri Windows 构建环境一键安装（国内镜像，大件默认装 D 盘）
# 用法（项目根目录下）：
#   powershell -ExecutionPolicy Bypass -File scripts\setup-windows-tauri-env.ps1
# 装完环境顺带打包加 -Build：
#   powershell -ExecutionPolicy Bypass -File scripts\setup-windows-tauri-env.ps1 -Build
# 自定义工具目录加 -ToolDir，如 -ToolDir E:\RustTools
# 说明：Rust 工具链 / cargo 缓存 / MSVC 主体装在工具目录；
#       Windows SDK 与 VS 安装器受 VS 安装器限制固定 C 盘（约 2-3GB），无法更改

param([switch]$Build, [string]$ToolDir = 'D:\RustTools')

$ErrorActionPreference = 'Stop'

$rustHome = Join-Path $ToolDir 'rustup'
$cargoHome = Join-Path $ToolDir 'cargo'
$vsPath = Join-Path $ToolDir 'BuildTools'
$vsCache = Join-Path $ToolDir 'vscache'

# 第 1 步：Rust（rsproxy 镜像），菜单出现时输入 1 安装 stable MSVC 工具链
# 先持久化 RUSTUP_HOME / CARGO_HOME，安装器与后续会话都使用工具目录
Write-Host "==> [1/4] 安装 Rust（rsproxy 镜像，装到 $rustHome）" -ForegroundColor Cyan
[System.Environment]::SetEnvironmentVariable('RUSTUP_HOME', $rustHome, 'User')
[System.Environment]::SetEnvironmentVariable('CARGO_HOME', $cargoHome, 'User')
$env:RUSTUP_HOME = $rustHome
$env:CARGO_HOME = $cargoHome
$env:RUSTUP_DIST_SERVER = 'https://rsproxy.cn'
$env:RUSTUP_UPDATE_ROOT = 'https://rsproxy.cn/rustup'
$rustupExe = Join-Path $env:TEMP 'rustup-init.exe'
Invoke-WebRequest -Uri 'https://rsproxy.cn/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe' -OutFile $rustupExe
& $rustupExe

# 第 2 步：MSVC 构建工具（静默安装，无输出，10-20 分钟，任务管理器可见子进程）
Write-Host "==> [2/4] 安装 MSVC 构建工具（静默，约 10-20 分钟，主体装到 $vsPath）" -ForegroundColor Cyan
$vsExe = Join-Path $env:TEMP 'vs_BuildTools.exe'
Invoke-WebRequest -Uri 'https://aka.ms/vs/17/release/vs_BuildTools.exe' -OutFile $vsExe
Start-Process -Wait $vsExe -ArgumentList '--quiet', '--norestart', '--add', 'Microsoft.VisualStudio.Workload.VCTools', '--includeRecommended', '--installPath', "`"$vsPath`"", '--cachePath', "`"$vsCache`""
# 安装包缓存装完即无用，清理回收空间
Remove-Item $vsCache -Recurse -Force -ErrorAction SilentlyContinue

# 第 3 步：crates 国内稀疏镜像（写入 CARGO_HOME，已有配置先备份）
Write-Host "==> [3/4] 写入 crates 国内镜像配置" -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $cargoHome | Out-Null
$cfg = Join-Path $cargoHome 'config.toml'
if (Test-Path $cfg) {
    Copy-Item $cfg "$cfg.bak" -Force
    Write-Host "已备份原有 config.toml 为 config.toml.bak"
}
Set-Content -Path $cfg -Value "[source.crates-io]`nreplace-with = 'rsproxy-sparse'`n`n[source.rsproxy-sparse]`nregistry = `"sparse+https://rsproxy.cn/index/`"`n`n[net]`ngit-fetch-with-cli = true`n"

# 第 4 步：刷新 PATH（rustup 新装的 cargo）并提示/执行打包
Write-Host "==> [4/4] 环境安装完成" -ForegroundColor Green
$env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')
if ($Build) {
    Write-Host "==> 执行 yarn tauri build（首次编译 5-15 分钟）" -ForegroundColor Cyan
    yarn tauri build
}
else {
    Write-Host "请重开 PowerShell 后执行：yarn tauri build" -ForegroundColor Yellow
}
Write-Host "产物：src-tauri\target\release\bundle\nsis\NovaRTC_0.1.0_x64-setup.exe"
