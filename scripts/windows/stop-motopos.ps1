# Dừng MotoPOS đang chạy nền (cả vòng lặp tự khởi động lại).
# Chỉ dừng tiến trình của thư mục MotoPOS này – không đụng tới phần mềm khác (VD: MedPOS) chạy chung máy.
param([switch]$Quiet)
$root = (Resolve-Path (Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) '..\..')).Path.TrimEnd('\')
$all = Get-CimInstance Win32_Process
$loops = $all | Where-Object { $_.Name -eq 'cmd.exe' -and $_.CommandLine -like '*start-motopos.bat*' }
$loopIds = @($loops | ForEach-Object { $_.ProcessId })
$servers = $all | Where-Object {
  $_.Name -eq 'node.exe' -and (
    ($loopIds -contains $_.ParentProcessId) -or
    ($_.CommandLine -like ('*' + $root + '\server\src\index.js*'))
  )
}
$procs = @($loops) + @($servers) | Where-Object { $_ }
foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
if (-not $Quiet) {
  if ($procs) { Write-Host 'Da dung MotoPOS.' -ForegroundColor Green } else { Write-Host 'MotoPOS khong chay.' }
}
