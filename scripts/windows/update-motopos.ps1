# Cập nhật MotoPOS lên phiên bản mới nhất trên GitHub rồi khởi động lại.
# Cách chạy: chuột phải file này > "Run with PowerShell"
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Resolve-Path (Join-Path $here '..\..')
Set-Location $root

Write-Host 'Dang sao luu truoc khi cap nhat...'
& (Join-Path $here 'stop-motopos.ps1') -Quiet
$data = Join-Path $root 'server\data'
if (Test-Path (Join-Path $data 'motopos.db')) {
  $dest = Join-Path $data ('pre-update-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
  New-Item -ItemType Directory -Force $dest | Out-Null
  Copy-Item (Join-Path $data 'motopos.db*') $dest
}

git pull
npm install
npm run build

Start-Process wscript.exe -ArgumentList ('"' + (Join-Path $here 'run-hidden.vbs') + '"')
Write-Host 'Da cap nhat va khoi dong lai MotoPOS.' -ForegroundColor Green
Read-Host 'Nhan Enter de dong'
