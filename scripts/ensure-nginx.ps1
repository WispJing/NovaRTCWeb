# 下载官方 Windows 版 Nginx 到项目内的 .runtime/nginx-bin，供 start-web-updates.cmd 在
# 本机没有 Nginx 时复用。仅首次需要联网，下载后离线复用；升级时同步更新版本和校验值。
$version = '1.30.9'
$expectedSHA256 = 'DB2ABD0F1A9FCEE92A07ECAEB929A721FE40EFE1171EA8CECB3317297791559A'

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$projectRoot = Split-Path -Parent $PSScriptRoot
$destination = Join-Path $projectRoot '.runtime\nginx-bin'
$nginxExe = Join-Path $destination 'nginx.exe'

if (Test-Path -LiteralPath $nginxExe) {
    Write-Host "Nginx 便携版已存在：$nginxExe"
    exit 0
}

$url = "https://nginx.org/download/nginx-$version.zip"
$archive = Join-Path $env:TEMP "novartc-nginx-$version.zip"
$unpack = Join-Path $destination '.unpack'

Write-Host "正在下载 Nginx $version：$url"
New-Item -ItemType Directory -Force -Path $destination | Out-Null
Remove-Item -LiteralPath $unpack -Recurse -Force -ErrorAction SilentlyContinue
try {
    Invoke-WebRequest -Uri $url -OutFile $archive -UseBasicParsing
    $actualSHA256 = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash
    if ($actualSHA256 -ne $expectedSHA256) {
        throw "Nginx 压缩包 SHA256 校验失败：$actualSHA256"
    }
    Expand-Archive -LiteralPath $archive -DestinationPath $unpack -Force
    $inner = Get-ChildItem -LiteralPath $unpack -Directory | Select-Object -First 1
    if (-not $inner) {
        throw '压缩包内没有 Nginx 目录'
    }
    Copy-Item -Path (Join-Path $inner.FullName '*') -Destination $destination -Recurse -Force
} finally {
    Remove-Item -LiteralPath $archive -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $unpack -Recurse -Force -ErrorAction SilentlyContinue
}

if (-not (Test-Path -LiteralPath $nginxExe)) {
    throw "未找到 $nginxExe"
}
Write-Host "Nginx 便携版已就绪：$nginxExe"
