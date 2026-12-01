# Cài MotoPOS tự chạy (ẩn) mỗi khi đăng nhập Windows, rồi khởi động ngay.
# Cách chạy: chuột phải file này > "Run with PowerShell"
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$vbs = Join-Path $here 'run-hidden.vbs'
$startup = [Environment]::GetFolderPath('Startup')
$lnkPath = Join-Path $startup 'MotoPOS.lnk'

$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut($lnkPath)
$lnk.TargetPath = 'wscript.exe'
$lnk.Arguments = '"' + $vbs + '"'
$lnk.WorkingDirectory = $here
$lnk.Description = 'MotoPOS - Quan ly cua hang phu tung xe may'
$lnk.Save()
Write-Host "Da tao loi tat khoi dong: $lnkPath" -ForegroundColor Green

& (Join-Path $here 'stop-motopos.ps1') -Quiet
Start-Process wscript.exe -ArgumentList ('"' + $vbs + '"')
Start-Sleep -Seconds 4
try {
  Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:4001/api/auth/status' -TimeoutSec 5 | Out-Null
  Write-Host 'MotoPOS dang chay tai http://localhost:4001' -ForegroundColor Green
} catch {
  Write-Host 'MotoPOS chua phan hoi. Xem nhat ky trong thu muc logs\motopos.log' -ForegroundColor Yellow
}
Read-Host 'Nhan Enter de dong'
